/**
 * Écran de debug (caché, accessible depuis Réglages › Outils de debug).
 * Sert à vérifier le modèle commun à la main : données de test, corbeille,
 * rappels calculés par créneau et notifications.
 */
import { isNull } from 'drizzle-orm';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { insertRow, tagEntity } from '@/core/data/entities';
import { relatedEntities } from '@/core/data/related';
import { listTrash, purgeTrash, restore, softDelete, type TrashItem } from '@/core/data/trash';
import { addDays, deviceTimeZone, todayIn } from '@/core/dates/local';
import { useDatabase } from '@/core/db';
import { event, person, place, reminder } from '@/core/db/schema';
import {
  encryptPayload,
  getDeviceKey,
  sendTestPush,
  syncNotifications,
  upcomingDigests,
} from '@/core/notifications';
import type { SlotDigest } from '@/core/reminders/schedule';
import { Button, Card, ListItem, Screen, useTheme } from '@/core/ui';

interface PersonSummary {
  id: string;
  name: string;
  details: string;
}

interface DebugData {
  people: PersonSummary[];
  trash: TrashItem[];
  digests: SlotDigest[];
}

const EMPTY: DebugData = { people: [], trash: [], digests: [] };

const SLOT_LABEL = { morning: 'matin', afternoon: 'fin d’après-midi' } as const;

export default function DebugScreen() {
  const theme = useTheme();
  const { db } = useDatabase();
  const [{ people, trash, digests }, setData] = useState<DebugData>(EMPTY);
  const [version, setVersion] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (): Promise<DebugData> => {
    const rows = await db.select().from(person).where(isNull(person.deletedAt));
    const summaries = await Promise.all(
      rows.map(async (p) => {
        const related = await relatedEntities(db, 'person', p.id);
        const reminders = related.events.reduce((n, e) => n + e.reminders.length, 0);
        return {
          id: p.id,
          name: [p.firstName, p.lastName].filter(Boolean).join(' '),
          details: `${related.events.length} évén. · ${reminders} rappel(s) · ${related.notes.length} note(s) · ${related.tags.map((t) => `#${t.name}`).join(' ')}`,
        };
      }),
    );
    return { people: summaries, trash: await listTrash(db), digests: await upcomingDigests(db) };
  }, [db]);

  useEffect(() => {
    let cancelled = false;
    load().then(
      (data) => !cancelled && setData(data),
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [load, version]);

  async function run(action: () => Promise<string | void>) {
    setBusy(true);
    setMessage(null);
    try {
      const result = await action();
      if (result) setMessage(result);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
      setVersion((v) => v + 1);
    }
  }

  const createSample = () =>
    run(async () => {
      const zone = deviceTimeZone();
      const today = todayIn(zone);
      const n = people.length + 1;
      const p = await insertRow(db, person, {
        firstName: `Test ${n}`,
        lastName: 'Debug',
        relation: 'friend',
        birthDay: 29,
        birthMonth: 2,
      });
      await insertRow(db, place, { name: 'Café test', city: 'Bucarest', timezone: zone });
      const daily = await insertRow(db, event, {
        title: `Appeler Test ${n}`,
        startAt: today,
        allDay: true,
        timezone: zone,
        rrule: 'FREQ=DAILY;COUNT=5',
        entityType: 'person',
        entityId: p.id,
      });
      await insertRow(db, reminder, { eventId: daily.id, offsetDays: 0, slot: 'morning' });
      await insertRow(db, reminder, { eventId: daily.id, offsetDays: 0, slot: 'afternoon' });
      const birthday = await insertRow(db, event, {
        title: `Anniversaire de Test ${n}`,
        startAt: '2000-02-29',
        allDay: true,
        timezone: zone,
        rrule: 'FREQ=YEARLY',
        entityType: 'person',
        entityId: p.id,
      });
      await insertRow(db, reminder, { eventId: birthday.id, offsetDays: 7, slot: 'morning' });
      const soon = await insertRow(db, event, {
        title: `Dîner avec Test ${n}`,
        startAt: `${addDays(today, 2)}T20:00`,
        timezone: zone,
        entityType: 'person',
        entityId: p.id,
      });
      await insertRow(db, reminder, { eventId: soon.id, offsetDays: 1, slot: 'afternoon' });
      await tagEntity(db, 'person', p.id, 'Debug');
      await syncNotifications(db).catch(() => null);
      return `Test ${n} créé : événement quotidien (5 j), anniversaire au 29/02, dîner dans 2 jours.`;
    });

  const remove = (id: string) =>
    run(async () => {
      await softDelete(db, 'person', id);
      await syncNotifications(db).catch(() => null);
    });

  const restoreItem = (item: TrashItem) =>
    run(async () => {
      await restore(db, item.type, item.id);
      await syncNotifications(db).catch(() => null);
    });

  const purgeAll = () =>
    run(async () => `${await purgeTrash(db, Date.now(), 0)} ligne(s) supprimée(s) définitivement.`);

  const sync = () =>
    run(async () => {
      const stored = await syncNotifications(db);
      return stored === null
        ? 'Notifications non activées (Réglages › Notifications).'
        : `${stored} créneau(x) envoyé(s) au serveur.`;
    });

  const testPush = () =>
    run(async () => {
      const payload = await encryptPayload(await getDeviceKey(), {
        title: 'Life Hub',
        body: 'Notification de test : le déchiffrement fonctionne.',
        url: '/',
        tag: 'test',
      });
      await sendTestPush(payload);
      return 'Notification de test envoyée.';
    });

  return (
    <Screen title="Debug">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
        <Button label="Retour" variant="secondary" size="sm" onPress={() => router.back()} />
        <Button
          label="Créer des données de test"
          size="sm"
          onPress={createSample}
          disabled={busy}
        />
        <Button label="Synchroniser" variant="secondary" size="sm" onPress={sync} disabled={busy} />
        <Button
          label="Notif. de test"
          variant="secondary"
          size="sm"
          onPress={testPush}
          disabled={busy}
        />
      </View>
      {message ? (
        <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>{message}</Text>
      ) : null}

      <Card title={`Personnes (${people.length})`} flush>
        {people.length === 0 ? <ListItem title="Aucune" last /> : null}
        {people.map((p, i) => (
          <ListItem
            key={p.id}
            title={p.name}
            subtitle={p.details}
            last={i === people.length - 1}
            right={
              <Button label="Supprimer" variant="danger" size="sm" onPress={() => remove(p.id)} />
            }
          />
        ))}
      </Card>

      <Card
        title={`Notifications prévues (${digests.length})`}
        flush
        footer="Une notification par jour et par créneau au plus, sur les 14 prochains jours."
      >
        {digests.length === 0 ? <ListItem title="Aucune" last /> : null}
        {digests.map((d, i) => (
          <ListItem
            key={`${d.day}-${d.slot}`}
            title={`${d.day} · ${SLOT_LABEL[d.slot]} — ${d.title}`}
            subtitle={d.body}
            last={i === digests.length - 1}
          />
        ))}
      </Card>

      <Card
        title={`Corbeille (${trash.length})`}
        flush
        footer="Vidée automatiquement après 30 jours."
      >
        {trash.map((item) => (
          <ListItem
            key={`${item.type}:${item.id}`}
            title={item.label}
            subtitle={`${item.type} · supprimé le ${new Date(item.deletedAt).toLocaleString('fr-FR')}`}
            right={
              <Button
                label="Restaurer"
                variant="ghost"
                size="sm"
                onPress={() => restoreItem(item)}
              />
            }
          />
        ))}
        <ListItem
          title="Vider la corbeille maintenant"
          destructive
          onPress={busy ? undefined : purgeAll}
          last
        />
      </Card>
    </Screen>
  );
}
