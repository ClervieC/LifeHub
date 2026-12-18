import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, Text, View, type TextInput } from 'react-native';

import { getFieldCipher } from '../../../core/crypto/fieldCipher';
import { useDatabase } from '../../../core/db';
import { scheduleSync } from '../../../core/notifications';
import { Avatar, Button, Card, Chip, Screen, TextField, useTheme } from '../../../core/ui';
import { pickFiles, squareThumbnail } from '../../../core/utils/files';
import { maskDateInput } from '../../../core/utils/text';
import { CityField } from '../components/CityField';
import { ContactsEditor } from '../components/ContactsEditor';
import { CONTACT_FREQUENCIES } from '../distance';
import {
  birthdayInput,
  emptyFriendInput,
  facetValues,
  initials,
  isBirthdayInProgress,
  parseBirthday,
  splitLines,
  splitList,
  type FriendInput,
} from '../model';
import { getFriend, listFriends, saveFriend } from '../queries';
import { LIKE_KINDS, type LikeKind } from '../schema';

export const LIKE_LABELS: Record<LikeKind, string> = {
  like: 'Aime',
  dislike: 'N’aime pas',
  allergy: 'Allergies alimentaires',
  gift: 'Idées de cadeaux',
};

/** Champs texte du formulaire (listes saisies en texte, converties à l'enregistrement). */
interface FormText {
  birthday: string;
  groups: string;
  languages: string;
  tags: string;
  likes: Record<LikeKind, string>;
}

function toText(input: FriendInput): FormText {
  return {
    birthday: birthdayInput(input.birthday),
    groups: input.groups.join(', '),
    languages: input.languages.join(', '),
    tags: input.tags.join(', '),
    likes: {
      like: input.likes.like.join('\n'),
      dislike: input.likes.dislike.join('\n'),
      allergy: input.likes.allergy.join('\n'),
      gift: input.likes.gift.join('\n'),
    },
  };
}

/** Ajoute une valeur à une liste séparée par des virgules (puces de suggestion). */
function appendToList(text: string, value: string): string {
  const items = splitList(text);
  if (items.some((i) => i.toLowerCase() === value.toLowerCase())) return text;
  return [...items, value].join(', ');
}

export function FriendFormScreen({ id }: { id?: string }) {
  const theme = useTheme();
  const { db } = useDatabase();
  const [input, setInput] = useState<FriendInput>(emptyFriendInput);
  const [text, setText] = useState<FormText>(() => toText(emptyFriendInput()));
  const [loaded, setLoaded] = useState(!id);
  const [suggestions, setSuggestions] = useState<{ groups: string[]; tags: string[] }>({
    groups: [],
    tags: [],
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const firstField = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const friends = await listFriends(db);
      if (!active) return;
      setSuggestions({
        groups: facetValues(friends.flatMap((f) => f.groups)),
        tags: facetValues(friends.flatMap((f) => f.tags)),
      });
      if (id) {
        const detail = await getFriend(db, await getFieldCipher(), id);
        if (!active) return;
        if (detail) {
          setInput(detail.input);
          setText(toText(detail.input));
        } else setError('Fiche introuvable.');
        setLoaded(true);
      }
    })().catch((e: unknown) => active && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      active = false;
    };
  }, [db, id]);

  const set = (patch: Partial<FriendInput>) => setInput((prev) => ({ ...prev, ...patch }));
  const setTextField = (patch: Partial<FormText>) => setText((prev) => ({ ...prev, ...patch }));

  const birthday = parseBirthday(text.birthday);

  async function choosePhoto() {
    const [file] = await pickFiles('image/*');
    if (!file) return;
    try {
      set({ photoUri: await squareThumbnail(file) });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function save(another: boolean) {
    setError(null);
    setSaved(null);
    if (!input.firstName.trim()) {
      setError('Le prénom est obligatoire.');
      return;
    }
    if (birthday === 'invalid') {
      setError('Anniversaire illisible : JJ/MM ou JJ/MM/AAAA.');
      return;
    }
    setSaving(true);
    try {
      const values: FriendInput = {
        ...input,
        birthday,
        groups: splitList(text.groups),
        languages: splitList(text.languages),
        tags: splitList(text.tags),
        likes: {
          like: splitLines(text.likes.like),
          dislike: splitLines(text.likes.dislike),
          allergy: splitLines(text.likes.allergy),
          gift: splitLines(text.likes.gift),
        },
      };
      const savedId = await saveFriend(db, await getFieldCipher(), values, id);
      scheduleSync(db); // rappels d'anniversaire
      if (another) {
        setSaved(`${values.firstName} enregistré·e.`);
        setInput(emptyFriendInput());
        setText(toText(emptyFriendInput()));
        firstField.current?.focus();
      } else if (id) {
        router.back();
      } else {
        router.replace({ pathname: '/friends/[id]', params: { id: savedId } });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen title={id ? 'Modifier' : 'Nouvel ami'} onBack={() => router.back()}>
      {!loaded ? null : (
        <>
          <Card title="Identité" accent="coral">
            <View style={{ gap: theme.spacing.md }}>
              <View style={[styles.row, { gap: theme.spacing.md }]}>
                <Avatar
                  uri={input.photoUri}
                  colorKey={`${input.firstName} ${input.lastName}`.trim() || undefined}
                  initials={initials({
                    firstName: input.firstName || '?',
                    lastName: input.lastName,
                  })}
                  size={64}
                />
                <View style={[styles.row, { gap: theme.spacing.sm }]}>
                  <Button
                    label={input.photoUri ? 'Changer' : 'Photo'}
                    size="sm"
                    variant="secondary"
                    onPress={() => void choosePhoto()}
                  />
                  {input.photoUri ? (
                    <Button
                      label="Retirer"
                      size="sm"
                      variant="ghost"
                      onPress={() => set({ photoUri: null })}
                    />
                  ) : null}
                </View>
              </View>
              <TextField
                ref={firstField}
                label="Prénom *"
                value={input.firstName}
                onChangeText={(firstName) => set({ firstName })}
                autoComplete="off"
                autoFocus={!id}
              />
              <View style={[styles.row, { gap: theme.spacing.sm }]}>
                <View style={styles.flex}>
                  <TextField
                    label="Nom"
                    value={input.lastName}
                    onChangeText={(lastName) => set({ lastName })}
                    autoComplete="off"
                  />
                </View>
                <View style={styles.flex}>
                  <TextField
                    label="Surnom"
                    value={input.nickname}
                    onChangeText={(nickname) => set({ nickname })}
                    autoComplete="off"
                  />
                </View>
              </View>
              <TextField
                label="Anniversaire"
                value={text.birthday}
                onChangeText={(value) =>
                  setTextField({ birthday: maskDateInput(value, text.birthday) })
                }
                placeholder="JJ/MM ou JJ/MM/AAAA"
                inputMode="numeric"
                error={
                  birthday === 'invalid' && !isBirthdayInProgress(text.birthday)
                    ? 'Date impossible.'
                    : undefined
                }
                hint="Rappels le matin, 7 jours avant et le jour J."
              />
            </View>
          </Card>

          <Card title="Où" accent="coral">
            <View style={{ gap: theme.spacing.md }}>
              <CityField value={input.city} onChange={(city) => set({ city })} />
              <TextField
                label="Adresse postale"
                value={input.address}
                onChangeText={(address) => set({ address })}
                multiline
                numberOfLines={3}
                style={styles.multiline}
                placeholder={'12 rue de la Paix\n69002 Lyon'}
                hint="Chiffrée sur l’appareil."
              />
            </View>
          </Card>

          <Card title="Contacts" accent="coral">
            <ContactsEditor value={input.contacts} onChange={(contacts) => set({ contacts })} />
          </Card>

          <Card title="Notre histoire" accent="coral">
            <View style={{ gap: theme.spacing.md }}>
              <View style={{ gap: theme.spacing.xs }}>
                <TextField
                  label="Groupes"
                  value={text.groups}
                  onChangeText={(groups) => setTextField({ groups })}
                  placeholder="Promo 2015, stage Airbus, voyage Japon"
                />
                <Suggestions
                  values={suggestions.groups}
                  current={text.groups}
                  onPick={(v) => setTextField({ groups: appendToList(text.groups, v) })}
                />
              </View>
              <TextField
                label="Comment on s’est rencontrés"
                value={input.howWeMet}
                onChangeText={(howWeMet) => set({ howWeMet })}
                multiline
                style={styles.multiline}
              />
              <View style={[styles.row, { gap: theme.spacing.sm }]}>
                <View style={styles.flex}>
                  <TextField
                    label="Depuis"
                    value={input.metSince}
                    onChangeText={(metSince) => set({ metSince })}
                    placeholder="2015"
                  />
                </View>
                <View style={styles.flex}>
                  <TextField
                    label="Langues"
                    value={text.languages}
                    onChangeText={(languages) => setTextField({ languages })}
                    placeholder="français, roumain"
                  />
                </View>
              </View>
              <View style={{ gap: theme.spacing.xs }}>
                <TextField
                  label="Tags"
                  value={text.tags}
                  onChangeText={(tags) => setTextField({ tags })}
                  placeholder="escalade, voisins"
                  autoCapitalize="none"
                />
                <Suggestions
                  values={suggestions.tags}
                  current={text.tags}
                  onPick={(v) => setTextField({ tags: appendToList(text.tags, v) })}
                />
              </View>
              <View style={{ gap: theme.spacing.xs }}>
                <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                  Donner des nouvelles
                </Text>
                <View style={[styles.wrap, { gap: theme.spacing.xs }]}>
                  <Chip
                    label="Pas de suivi"
                    selected={input.contactEveryDays === null}
                    onPress={() => set({ contactEveryDays: null })}
                  />
                  {CONTACT_FREQUENCIES.map((f) => (
                    <Chip
                      key={f.days}
                      label={f.label}
                      selected={input.contactEveryDays === f.days}
                      onPress={() => set({ contactEveryDays: f.days })}
                    />
                  ))}
                </View>
              </View>
            </View>
          </Card>

          <Card title="Goûts" accent="coral" footer="Une entrée par ligne.">
            <View style={{ gap: theme.spacing.md }}>
              {LIKE_KINDS.map((kind) => (
                <TextField
                  key={kind}
                  label={LIKE_LABELS[kind]}
                  value={text.likes[kind]}
                  onChangeText={(value) =>
                    setTextField({ likes: { ...text.likes, [kind]: value } })
                  }
                  multiline
                  style={styles.multiline}
                />
              ))}
            </View>
          </Card>

          {error ? (
            <Text style={[theme.typography.body, { color: theme.colors.danger }]}>{error}</Text>
          ) : null}
          {saved ? (
            <Text style={[theme.typography.body, { color: theme.colors.success }]}>{saved}</Text>
          ) : null}
          <View style={{ gap: theme.spacing.sm }}>
            <Button label="Enregistrer" onPress={() => void save(false)} loading={saving} />
            {!id ? (
              <Button
                label="Enregistrer et en ajouter un autre"
                variant="secondary"
                onPress={() => void save(true)}
                disabled={saving}
              />
            ) : null}
          </View>
        </>
      )}
    </Screen>
  );
}

function Suggestions({
  values,
  current,
  onPick,
}: {
  values: string[];
  current: string;
  onPick: (value: string) => void;
}) {
  const theme = useTheme();
  const taken = new Set(splitList(current).map((v) => v.toLowerCase()));
  const rest = values.filter((v) => !taken.has(v.toLowerCase())).slice(0, 8);
  if (rest.length === 0) return null;
  return (
    <View style={[styles.wrap, { gap: theme.spacing.xs }]}>
      {rest.map((v) => (
        <Chip key={v} label={v} icon="add" onPress={() => onPick(v)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  multiline: { minHeight: 72, textAlignVertical: 'top' },
});
