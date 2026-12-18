import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getFieldCipher } from '../../../core/crypto/fieldCipher';
import { deviceTimeZone, todayIn } from '../../../core/dates/local';
import { nextOccurrence } from '../../../core/dates/recurrence';
import { useDatabase } from '../../../core/db';
import { scheduleSync } from '../../../core/notifications';
import {
  Avatar,
  Button,
  Card,
  Chip,
  EmptyState,
  Icon,
  ListItem,
  Screen,
  TextField,
  useTheme,
} from '../../../core/ui';
import { confirmAction, copyText, openContactUrl } from '../actions';
import { countryName } from '../cities';
import { MovesCard } from '../components/MovesCard';
import { NewsCard } from '../components/NewsCard';
import { CONTACT_ACCENTS, CONTACT_ICONS, CONTACT_LABELS, contactUrl } from '../contacts';
import { useFocusData, useNow } from '../hooks';
import { ageOn, daysUntilBirthday, displayName, formatBirthday, initials } from '../model';
import {
  addMove,
  addNote,
  deleteFriend,
  deleteInteraction,
  deleteMove,
  getFriend,
  logInteraction,
  setMoveDate,
} from '../queries';
import { LIKE_KINDS } from '../schema';
import { localClock } from '../time';
import { LIKE_LABELS } from './FriendFormScreen';

const QUICK_TYPES = ['whatsapp', 'instagram', 'email', 'phone'] as const;

const LIKE_ACCENTS = {
  like: 'mint',
  dislike: 'lavender',
  allergy: 'coral',
  gift: 'yellow',
} as const;

function formatDay(day: string): string {
  const [y, m, d] = day.slice(0, 10).split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function FriendDetailScreen({ id }: { id: string }) {
  const theme = useTheme();
  const { db } = useDatabase();
  const load = useCallback(async () => getFriend(db, await getFieldCipher(), id), [db, id]);
  const { data: friend, loaded, error, reload } = useFocusData(load);
  const [noteText, setNoteText] = useState('');
  const [copied, setCopied] = useState(false);
  const now = useNow();
  const here = deviceTimeZone();
  const today = todayIn(here, now);

  if (error) {
    return (
      <Screen onBack={() => router.back()}>
        <Text style={{ color: theme.colors.danger }}>{error}</Text>
      </Screen>
    );
  }
  if (!loaded) return <Screen onBack={() => router.back()} />;
  if (!friend) {
    return (
      <Screen onBack={() => router.back()}>
        <EmptyState
          icon="person_off"
          title="Fiche introuvable"
          message="Elle est peut-être dans la corbeille."
        />
      </Screen>
    );
  }

  const f = friend.input;
  const name = displayName({ firstName: f.firstName, lastName: f.lastName || null });
  const clock = f.city?.timezone ? localClock(f.city.timezone, here, now) : null;
  const age = f.birthday ? ageOn(f.birthday, today) : null;
  const inDays = f.birthday ? daysUntilBirthday(f.birthday, today) : null;

  // Actions rapides : le moyen préféré d'abord, un bouton par type.
  const quick = QUICK_TYPES.flatMap((type) => {
    const contact =
      friend.contacts.find((c) => c.type === type && c.preferred) ??
      friend.contacts.find((c) => c.type === type && contactUrl(type, c.value));
    const url = contact ? contactUrl(type, contact.value) : null;
    return url ? [{ type, url, preferred: !!contact?.preferred }] : [];
  }).sort((a, b) => Number(b.preferred) - Number(a.preferred));

  async function remove() {
    if (!confirmAction(`Mettre la fiche de ${name} à la corbeille ? (restaurable 30 jours)`))
      return;
    await deleteFriend(db, id);
    scheduleSync(db);
    router.back();
  }

  async function saveNote() {
    if (!noteText.trim()) return;
    await addNote(db, id, noteText);
    setNoteText('');
    reload();
  }

  const hasLikes = LIKE_KINDS.some((k) => f.likes[k].length > 0);
  const about = [
    f.groups.length ? ['Groupes', f.groups.join(', ')] : null,
    f.howWeMet ? ['Rencontre', f.howWeMet] : null,
    f.metSince ? ['Depuis', f.metSince] : null,
    f.languages.length ? ['Langues', f.languages.join(', ')] : null,
  ].filter((x): x is [string, string] => x !== null);

  const muted = { color: theme.colors.textMuted };
  const events = friend.related.events
    .map((e) => ({ e, next: e.rrule ? nextOccurrence(e, today) : e.startAt }))
    .sort((a, b) => (a.next ?? '9').localeCompare(b.next ?? '9'));

  return (
    <Screen
      onBack={() => router.back()}
      actions={
        <Button
          label="Modifier"
          size="sm"
          variant="secondary"
          onPress={() => router.push({ pathname: '/friends/[id]/edit', params: { id } })}
        />
      }
    >
      {/* En-tête */}
      <View style={[styles.header, { gap: theme.spacing.md }]}>
        <Avatar
          uri={f.photoUri}
          initials={initials({ firstName: f.firstName, lastName: f.lastName })}
          colorKey={name}
          size={76}
        />
        <View style={[styles.flex, { gap: 2 }]}>
          <Text style={[theme.typography.title, { color: theme.colors.text }]} numberOfLines={2}>
            {name}
          </Text>
          {f.nickname ? <Text style={[theme.typography.body, muted]}>« {f.nickname} »</Text> : null}
          {f.city ? (
            <Text style={[theme.typography.body, muted]}>
              {f.city.name}, {countryName(f.city.country)}
              {clock ? (
                <Text style={{ color: theme.colors.text }}>
                  {'  '}
                  {clock.time}
                  {clock.difference
                    ? ` (${clock.difference}${clock.dayShift ? `, ${clock.dayShift}` : ''})`
                    : ''}
                </Text>
              ) : null}
            </Text>
          ) : null}
          {f.birthday ? (
            <Text style={[theme.typography.body, muted]}>
              🎂 {formatBirthday({ ...f.birthday, year: null })}
              {age !== null ? ` · ${inDays === 0 ? age : age + 1} ans` : ''}
              {inDays === 0 ? ' · aujourd’hui !' : ` · dans ${inDays} j`}
            </Text>
          ) : null}
        </View>
      </View>

      {quick.length > 0 ? (
        <View style={[styles.quick, { gap: theme.spacing.sm }]}>
          {quick.map((q) => (
            <Pressable
              key={q.type}
              onPress={() => openContactUrl(q.url)}
              accessibilityRole="link"
              style={({ pressed }) => [
                styles.quickButton,
                {
                  backgroundColor: theme.accents[CONTACT_ACCENTS[q.type]].soft,
                  opacity: pressed ? 0.75 : 1,
                  borderColor: q.preferred
                    ? theme.accents[CONTACT_ACCENTS[q.type]].strong
                    : 'transparent',
                  borderRadius: theme.radius.md,
                  gap: 2,
                },
              ]}
            >
              <Icon
                name={CONTACT_ICONS[q.type]}
                size={22}
                color={theme.accents[CONTACT_ACCENTS[q.type]].strong}
              />
              <Text
                style={[
                  theme.typography.caption,
                  { color: theme.accents[CONTACT_ACCENTS[q.type]].strong, fontWeight: '600' },
                ]}
              >
                {q.type === 'phone' ? 'Appeler' : CONTACT_LABELS[q.type]}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <NewsCard
        interactions={friend.interactions}
        everyDays={f.contactEveryDays}
        today={today}
        onLog={(kind) => void logInteraction(db, id, kind, today).then(reload)}
        onDelete={(interactionId) => void deleteInteraction(db, interactionId).then(reload)}
      />

      {friend.contacts.length > 0 ? (
        <Card title="Contacts" accent="coral" flush>
          {friend.contacts.map((c, i) => {
            const url = contactUrl(c.type, c.value);
            return (
              <ListItem
                key={c.id}
                title={c.value}
                subtitle={`${CONTACT_LABELS[c.type]}${c.preferred ? ' · préféré' : ''}`}
                left={
                  <Icon name={CONTACT_ICONS[c.type]} size={18} color={theme.colors.textMuted} />
                }
                onPress={url ? () => openContactUrl(url) : undefined}
                last={i === friend.contacts.length - 1}
              />
            );
          })}
        </Card>
      ) : null}

      {f.address || friend.addressUnreadable ? (
        <Card
          title="Adresse postale"
          footer={copied ? 'Adresse copiée.' : 'Chiffrée sur l’appareil.'}
        >
          {friend.addressUnreadable ? (
            <Text style={{ color: theme.colors.danger }}>
              Adresse illisible : la clé de chiffrement de cet appareil a changé.
            </Text>
          ) : (
            <View style={[styles.header, { gap: theme.spacing.md }]}>
              <Text
                selectable
                style={[theme.typography.body, styles.flex, { color: theme.colors.text }]}
              >
                {f.address}
              </Text>
              <Button
                label="Copier"
                size="sm"
                variant="ghost"
                onPress={() => void copyText(f.address).then(setCopied)}
              />
            </View>
          )}
        </Card>
      ) : null}

      {hasLikes ? (
        <Card title="Goûts" accent="coral">
          <View style={{ gap: theme.spacing.md }}>
            {LIKE_KINDS.filter((k) => f.likes[k].length > 0).map((k) => (
              <View key={k} style={{ gap: theme.spacing.xs }}>
                <Text style={[theme.typography.caption, muted]}>{LIKE_LABELS[k]}</Text>
                <View style={[styles.wrap, { gap: theme.spacing.xs }]}>
                  {f.likes[k].map((item) => (
                    <Chip
                      key={item}
                      label={item}
                      accent={LIKE_ACCENTS[k]}
                      icon={k === 'allergy' ? 'warning' : undefined}
                    />
                  ))}
                </View>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      {about.length > 0 || f.tags.length > 0 ? (
        <Card title="Notre histoire" accent="coral" flush>
          {about.map(([label, value], i) => (
            <ListItem
              key={label}
              title={value}
              subtitle={label}
              last={i === about.length - 1 && f.tags.length === 0}
            />
          ))}
          {f.tags.length > 0 ? (
            <View style={[styles.wrap, { gap: theme.spacing.xs, padding: theme.spacing.md }]}>
              {f.tags.map((t) => (
                <Chip key={t} label={`#${t}`} accent="lavender" />
              ))}
            </View>
          ) : null}
        </Card>
      ) : null}

      <MovesCard
        moves={friend.moves}
        onAdd={async (city, movedOn) => {
          await addMove(db, id, city, movedOn);
          reload();
        }}
        onDate={async (move, movedOn) => {
          await setMoveDate(db, id, move, movedOn);
          reload();
        }}
        onDelete={async (moveId) => {
          await deleteMove(db, moveId);
          reload();
        }}
      />

      <Card title="Notes" accent="coral">
        <View style={{ gap: theme.spacing.sm }}>
          {friend.related.notes
            .slice()
            .sort((a, b) => b.createdAt - a.createdAt)
            .map((n) => (
              <View key={n.id} style={{ gap: 2 }}>
                <Text style={[theme.typography.body, { color: theme.colors.text }]}>{n.body}</Text>
                <Text style={[theme.typography.caption, muted]}>
                  {new Date(n.createdAt).toLocaleDateString('fr-FR')}
                </Text>
              </View>
            ))}
          <TextField
            value={noteText}
            onChangeText={setNoteText}
            placeholder="Ajouter une note…"
            multiline
            style={{ minHeight: 44 }}
          />
          {noteText.trim() ? (
            <Button label="Ajouter la note" size="sm" onPress={() => void saveNote()} />
          ) : null}
        </View>
      </Card>

      {events.length > 0 ? (
        <Card title="Événements" accent="coral" flush>
          {events.map(({ e, next }, i) => (
            <ListItem
              key={e.id}
              title={e.title}
              subtitle={[
                next ? (e.rrule ? `Prochain : ${formatDay(next)}` : formatDay(next)) : 'Terminé',
                e.reminders.length ? `${e.reminders.length} rappel(s)` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              left={
                <Icon
                  name={e.rrule ? 'event_repeat' : 'event'}
                  size={18}
                  color={theme.colors.textMuted}
                />
              }
              last={i === events.length - 1}
            />
          ))}
        </Card>
      ) : null}

      <Button label="Mettre à la corbeille" variant="danger" onPress={() => void remove()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center' },
  quick: { flexDirection: 'row' },
  quickButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 60,
    borderWidth: StyleSheet.hairlineWidth,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
});
