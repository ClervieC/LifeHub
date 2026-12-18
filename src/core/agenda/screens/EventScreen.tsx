import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useDatabase } from '../../db';
import type { ReminderSlot } from '../../db/schema';
import { linkForEvent, moduleOf, type ModuleDefinition } from '../../modules/types';
import { scheduleSync } from '../../notifications';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  ListItem,
  Screen,
  TextField,
  useFocusData,
  useTheme,
} from '../../ui';
import { recurrenceLabel } from '../agenda';
import { dayInput, longDay, parseDayInput, parseTimeInput } from '../format';
import { deleteEvent, getEvent, updateEvent, type EventDetail } from '../queries';

const SLOTS: { value: ReminderSlot | null; label: string }[] = [
  { value: null, label: 'Aucun' },
  { value: 'morning', label: 'Le matin' },
  { value: 'afternoon', label: 'En fin d’après-midi' },
];

const confirm = (message: string) => typeof window !== 'undefined' && window.confirm(message);

/**
 * Fiche d'un événement. Ceux de l'agenda (« core ») se modifient ici ;
 * ceux d'un module (anniversaire…) renvoient vers la page du module.
 */
export function EventScreen({ id, modules }: { id: string; modules: readonly ModuleDefinition[] }) {
  const theme = useTheme();
  const { db } = useDatabase();
  const load = useCallback(() => getEvent(db, id), [db, id]);
  const { data, loaded, error } = useFocusData(load);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (error) {
    return (
      <Screen onBack={back}>
        <Text style={{ color: theme.colors.danger }}>{error}</Text>
      </Screen>
    );
  }
  if (!loaded) return <Screen onBack={back} />;
  if (!data) {
    return (
      <Screen onBack={back}>
        <EmptyState
          icon="event_busy"
          title="Événement introuvable"
          message="Il est peut-être dans la corbeille."
        />
      </Screen>
    );
  }

  const e = data.event;
  const module = moduleOf(modules, e.sourceModule);
  if (module.id !== 'core') {
    const href = linkForEvent(modules, e);
    return (
      <Screen title={e.title} onBack={back}>
        <Card flush>
          <ListItem title={module.name} subtitle="Géré par ce module" />
          <ListItem
            title={
              e.allDay
                ? longDay(e.startAt)
                : `${longDay(e.startAt.slice(0, 10))} à ${e.startAt.slice(11)}`
            }
            subtitle={recurrenceLabel(e.rrule) ?? 'Une seule fois'}
            last
          />
        </Card>
        {href ? (
          <Button label={`Ouvrir dans ${module.name}`} onPress={() => router.push(href)} />
        ) : null}
      </Screen>
    );
  }

  return <CoreEventForm detail={data} onDone={back} />;
}

function CoreEventForm({ detail, onDone }: { detail: EventDetail; onDone: () => void }) {
  const theme = useTheme();
  const { db } = useDatabase();
  const e = detail.event;
  const sameDay = detail.reminders.find((r) => r.offsetDays === 0);

  const [title, setTitle] = useState(e.title);
  const [date, setDate] = useState(dayInput(e.startAt.slice(0, 10)));
  const [time, setTime] = useState(e.allDay ? '' : e.startAt.slice(11, 16));
  const [slot, setSlot] = useState<ReminderSlot | null>(sameDay?.active ? sameDay.slot : null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function save() {
    const day = parseDayInput(date);
    const t = parseTimeInput(time);
    if (!day) return setMessage('Date illisible (JJ/MM/AAAA).');
    if (t === 'invalid') return setMessage('Heure illisible (HH:MM), ou laisse vide.');
    setSaving(true);
    try {
      await updateEvent(db, e.id, { title, date: day, time: t, reminderSlot: slot });
      scheduleSync(db);
      onDone();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!confirm(`Mettre « ${e.title} » à la corbeille ? (restaurable 30 jours)`)) return;
    await deleteEvent(db, e.id);
    scheduleSync(db);
    onDone();
  }

  return (
    <Screen title="Événement" onBack={onDone}>
      <Card accent="yellow">
        <View style={{ gap: theme.spacing.md }}>
          <TextField label="Titre" value={title} onChangeText={setTitle} />
          <View style={[styles.row, { gap: theme.spacing.sm }]}>
            <View style={styles.flex}>
              <TextField
                label="Date"
                value={date}
                onChangeText={setDate}
                placeholder="JJ/MM/AAAA"
              />
            </View>
            <View style={styles.flex}>
              <TextField
                label="Heure"
                value={time}
                onChangeText={setTime}
                placeholder="Journée entière"
              />
            </View>
          </View>
          {e.rrule ? (
            <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
              {recurrenceLabel(e.rrule)} (à partir de cette date)
            </Text>
          ) : null}
          <View style={{ gap: theme.spacing.xs }}>
            <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
              Rappel le jour même
            </Text>
            <View style={[styles.wrap, { gap: theme.spacing.xs }]}>
              {SLOTS.map((s) => (
                <Chip
                  key={s.label}
                  label={s.label}
                  selected={slot === s.value}
                  onPress={() => setSlot(s.value)}
                />
              ))}
            </View>
          </View>
        </View>
      </Card>
      {message ? <Text style={{ color: theme.colors.danger }}>{message}</Text> : null}
      <Button label="Enregistrer" onPress={() => void save()} loading={saving} />
      <Button label="Mettre à la corbeille" variant="danger" onPress={() => void remove()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
});
