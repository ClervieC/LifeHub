import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { getFieldCipher } from '../../../core/crypto/fieldCipher';
import { useDatabase } from '../../../core/db';
import { scheduleSync } from '../../../core/notifications';
import { Avatar, Button, Card, Icon, ListItem, Screen, useTheme } from '../../../core/ui';
import { pickFiles, squareThumbnail } from '../../../core/utils/files';
import { loadCities, matchCity, toCityRef } from '../cities';
import { importContacts } from '../importContacts';
import { formatBirthday, initials } from '../model';
import { findByName } from '../queries';
import { fromPickedContact, parseVCards, type ImportedContact, type PickedContact } from '../vcard';

interface Candidate {
  contact: ImportedContact;
  selected: boolean;
  duplicate: boolean;
}

type ContactsApi = {
  select(props: string[], options: { multiple: boolean }): Promise<PickedContact[]>;
};

function contactPicker(): ContactsApi | null {
  const nav = navigator as Navigator & { contacts?: ContactsApi };
  return typeof window !== 'undefined' && 'ContactsManager' in window && nav.contacts
    ? nav.contacts
    : null;
}

export function ImportScreen() {
  const theme = useTheme();
  const { db } = useDatabase();
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const picker = contactPicker();

  async function addCandidates(contacts: ImportedContact[]) {
    const withDuplicates = await Promise.all(
      contacts.map(async (contact) => {
        const duplicate = (await findByName(db, contact.firstName, contact.lastName)).length > 0;
        return { contact, duplicate, selected: false };
      }),
    );
    setCandidates((prev) => [...prev, ...withDuplicates]);
    setMessage(
      contacts.length === 0
        ? 'Aucun contact lisible dans ce fichier.'
        : `${contacts.length} contact(s) trouvé(s) : coche ceux à importer.`,
    );
  }

  // Depuis un tap : Safari n'ouvre le sélecteur de fichiers que pendant un geste.
  async function chooseFile() {
    const files = await pickFiles('.vcf,text/vcard,text/x-vcard', true);
    if (files.length === 0) return;
    const texts = await Promise.all(files.map((f) => f.text()));
    await addCandidates(texts.flatMap(parseVCards));
  }

  async function chooseContacts() {
    if (!picker) return;
    const picked = await picker.select(['name', 'email', 'tel', 'address'], { multiple: true });
    await addCandidates(picked.map(fromPickedContact).filter((c) => c !== null));
  }

  const toggle = (i: number) =>
    setCandidates((prev) => prev.map((c, j) => (j === i ? { ...c, selected: !c.selected } : c)));
  const selected = candidates.filter((c) => c.selected);

  async function runImport() {
    setBusy(true);
    setMessage(null);
    try {
      const cities = await loadCities().catch(() => null);
      const items = await Promise.all(
        selected.map(async ({ contact }) => {
          const city =
            cities && contact.city ? matchCity(cities, contact.city, contact.country) : null;
          const photoUri = contact.photo
            ? await squareThumbnail(contact.photo).catch(() => null)
            : null;
          return { contact, city: city ? toCityRef(city) : null, photoUri };
        }),
      );
      const ids = await importContacts(db, await getFieldCipher(), items);
      scheduleSync(db);
      setCandidates([]);
      setMessage(`${ids.length} fiche(s) créée(s).`);
      router.back();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Importer" onBack={() => router.back()}>
      <Card
        footer={
          'Sur iPhone : Contacts › un contact › Partager le contact › Enregistrer dans Fichiers, ' +
          'puis choisis le fichier ici. Rien n’est importé sans ton choix.'
        }
      >
        <View style={{ gap: theme.spacing.sm }}>
          <Button label="Choisir un fichier .vcf" onPress={() => void chooseFile()} />
          {picker ? (
            <Button
              label="Choisir dans les contacts"
              variant="secondary"
              onPress={() => void chooseContacts()}
            />
          ) : null}
        </View>
      </Card>

      {message ? (
        <Text style={[theme.typography.body, { color: theme.colors.textMuted }]}>{message}</Text>
      ) : null}

      {candidates.length > 0 ? (
        <>
          <Card title={`${selected.length} / ${candidates.length} sélectionné(s)`} flush>
            {candidates.map((c, i) => (
              <ListItem
                key={i}
                title={[c.contact.firstName, c.contact.lastName].filter(Boolean).join(' ')}
                subtitle={[
                  c.duplicate ? 'Déjà dans tes amis' : null,
                  c.contact.birthday ? `🎂 ${formatBirthday(c.contact.birthday)}` : null,
                  c.contact.city || null,
                  c.contact.contacts.length ? `${c.contact.contacts.length} contact(s)` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                left={
                  <Avatar
                    uri={c.contact.photo}
                    initials={initials({
                      firstName: c.contact.firstName,
                      lastName: c.contact.lastName,
                    })}
                    size={36}
                  />
                }
                right={
                  <Icon
                    name={c.selected ? 'check_circle' : 'radio_button_unchecked'}
                    size={22}
                    color={c.selected ? theme.colors.primary : theme.colors.textMuted}
                  />
                }
                onPress={() => toggle(i)}
                last={i === candidates.length - 1}
              />
            ))}
          </Card>
          <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
            <Button
              label="Tout cocher"
              variant="secondary"
              size="sm"
              onPress={() =>
                setCandidates((prev) => prev.map((c) => ({ ...c, selected: !c.duplicate })))
              }
            />
            <Button
              label="Tout décocher"
              variant="ghost"
              size="sm"
              onPress={() => setCandidates((prev) => prev.map((c) => ({ ...c, selected: false })))}
            />
          </View>
          <Button
            label={`Importer ${selected.length} contact(s)`}
            onPress={() => void runImport()}
            disabled={selected.length === 0}
            loading={busy}
          />
        </>
      ) : null}
    </Screen>
  );
}
