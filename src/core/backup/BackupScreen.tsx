/**
 * Réglages › Sauvegarde : phrase de passe, code de récupération, sauvegardes sur le serveur,
 * export / import de fichier, restauration.
 */
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useDatabase } from '../db';
import type { ModuleDefinition } from '../modules/types';
import { GOOD_PASSPHRASE_LENGTH, MIN_PASSPHRASE_LENGTH } from '../crypto/masterKey';
import { Button, Card, Icon, ListItem, Screen, TextField, useTheme } from '../ui';
import { canShareFile, downloadFile, makeFile, pickFiles, shareFile } from '../utils/files';
import { backupFileName } from './format';
import { downloadBackup, KEEP_REMOTE, listRemoteBackups, type RemoteBackup } from './remote';
import {
  backupDateLabel,
  backupNow,
  buildBackupFile,
  buildPlainExport,
  changeMasterPassphrase,
  hasMasterKey,
  prepareRestore,
  readBackupState,
  remoteBackupAvailable,
  restoreBackup,
  setupPassphrase,
  sizeLabel,
  type PreparedRestore,
} from './service';

type Message = { text: string; tone: 'ok' | 'error' } | null;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const confirm = (message: string) => typeof window !== 'undefined' && window.confirm(message);

function strengthHint(length: number): string {
  if (length < MIN_PASSPHRASE_LENGTH) return `Au moins ${MIN_PASSPHRASE_LENGTH} caractères.`;
  if (length < GOOD_PASSPHRASE_LENGTH) {
    return `Correcte. ${GOOD_PASSPHRASE_LENGTH} caractères ou plus, c’est mieux : 4 mots au hasard, par exemple.`;
  }
  return 'Solide.';
}

export function BackupScreen({ modules }: { modules: readonly ModuleDefinition[] }) {
  const theme = useTheme();
  const { sqlite } = useDatabase();
  const fields = useMemo(() => modules.flatMap((m) => m.encryptedFields ?? []), [modules]);

  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [status, setStatus] = useState(readBackupState);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [remote, setRemote] = useState<RemoteBackup[] | null>(null);
  const [remoteError, setRemoteError] = useState<string | null>(null);
  const [remoteVersion, setRemoteVersion] = useState(0);
  const [restore, setRestore] = useState<PreparedRestore | null>(null);
  const [changing, setChanging] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<Message>(null);

  useEffect(() => {
    let active = true;
    hasMasterKey().then(
      (value) => active && setHasKey(value),
      () => active && setHasKey(false),
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!remoteBackupAvailable) return;
    let active = true;
    listRemoteBackups().then(
      (list) => {
        if (!active) return;
        setRemote(list);
        setRemoteError(null);
      },
      (error: unknown) => active && setRemoteError(errorText(error)),
    );
    return () => {
      active = false;
    };
  }, [remoteVersion]);

  const run = useCallback(async (id: string, action: () => Promise<string | void>) => {
    setBusy(id);
    setMessage(null);
    try {
      const text = await action();
      if (text) setMessage({ text, tone: 'ok' });
    } catch (error) {
      setMessage({ text: errorText(error), tone: 'error' });
    } finally {
      setBusy(null);
      setStatus(readBackupState());
    }
  }, []);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/settings'));

  const create = (passphrase: string) =>
    run('create', async () => {
      setRecoveryCode(await setupPassphrase(sqlite, fields, passphrase));
      setHasKey(true);
    });

  const saveNow = () =>
    run('backup', async () => {
      await backupNow(sqlite);
      setRemoteVersion((v) => v + 1);
      return 'Sauvegarde envoyée.';
    });

  /** Ordinateur : téléchargement direct. iPhone : bouton « Enregistrer » (partage = tap). */
  const offer = (file: File) => {
    if (canShareFile(file)) setPendingFile(file);
    else downloadFile(file);
  };

  const exportEncrypted = () =>
    run('export', async () => {
      const { bytes, createdAt } = await buildBackupFile(sqlite);
      offer(makeFile(bytes, `lifehub-${backupFileName(createdAt)}`, 'application/octet-stream'));
    });

  const exportPlain = () => {
    if (
      !confirm(
        'Export EN CLAIR : adresses et autres données sensibles seront lisibles par quiconque obtient le fichier. Continuer ?',
      )
    ) {
      return;
    }
    void run('plain', async () => {
      const json = await buildPlainExport(sqlite, fields);
      const day = new Date().toISOString().slice(0, 10);
      offer(makeFile(json, `lifehub-en-clair-${day}.json`, 'application/json'));
    });
  };

  const importFile = async () => {
    // Pas de filtre d'extension : iOS grise les fichiers d'un type qu'il ne connaît pas.
    const [file] = await pickFiles('');
    if (!file) return;
    await run('import', async () => {
      setRestore(await prepareRestore(new Uint8Array(await file.arrayBuffer())));
    });
  };

  const pickRemote = (backup: RemoteBackup) =>
    run(`remote:${backup.path}`, async () => {
      setRestore(await prepareRestore(await downloadBackup(backup.path)));
    });

  const doRestore = (secret: string | undefined) => {
    const prepared = restore;
    if (!prepared) return;
    if (!confirm('Remplacer TOUTES les données de cet appareil par cette sauvegarde ?')) return;
    void run('restore', async () => {
      await restoreBackup(sqlite, prepared, secret);
      setRestore(null);
      // Rechargement : caches, rappels et notifications repartent de la base restaurée.
      setTimeout(() => window.location.replace('/'), 800);
      return 'Restauration terminée. Redémarrage…';
    });
  };

  const latest = remote?.[0];

  return (
    <Screen title="Sauvegarde" onBack={back}>
      {message ? (
        <Text
          style={[
            theme.typography.body,
            { color: message.tone === 'error' ? theme.colors.danger : theme.accents.mint.strong },
          ]}
        >
          {message.text}
        </Text>
      ) : null}

      {restore ? (
        <RestorePanel
          prepared={restore}
          busy={busy === 'restore'}
          onCancel={() => setRestore(null)}
          onRestore={doRestore}
        />
      ) : null}

      {recoveryCode ? (
        <RecoveryCodeCard code={recoveryCode} onDone={() => setRecoveryCode(null)} />
      ) : null}

      {hasKey === false && !restore ? (
        <>
          {latest ? (
            <Card title="Nouvel appareil ?" accent="peach" flush>
              <ListItem
                title={`Restaurer la sauvegarde du ${backupDateLabel(latest.createdAt)}`}
                subtitle="Avec ta phrase de passe ou ton code de récupération"
                left={
                  <Icon
                    name="settings_backup_restore"
                    size={20}
                    color={theme.accents.peach.strong}
                  />
                }
                onPress={busy ? undefined : () => void pickRemote(latest)}
                last
              />
            </Card>
          ) : null}
          <PassphraseSetup busy={busy === 'create'} onCreate={(p) => void create(p)} />
        </>
      ) : null}

      {hasKey && !recoveryCode ? (
        <>
          {remoteBackupAvailable ? (
            <Card
              title="Sur le serveur"
              accent="mint"
              flush
              footer={`Chiffrées avant l’envoi : le serveur ne voit qu’une date et une taille. Automatique une fois par jour quand l’appli est ouverte et en ligne. Les ${KEEP_REMOTE} dernières sont gardées.`}
            >
              <ListItem
                title={
                  status.lastAt
                    ? `Dernière : ${backupDateLabel(status.lastAt)}`
                    : 'Aucune sauvegarde pour l’instant'
                }
                subtitle={status.lastError ? `Échec : ${status.lastError}` : undefined}
                right={
                  <Button
                    label="Sauvegarder"
                    size="sm"
                    onPress={() => void saveNow()}
                    loading={busy === 'backup'}
                    disabled={busy !== null}
                  />
                }
                last={!remote?.length}
              />
              {(remote ?? []).slice(0, 10).map((backup, i, list) => (
                <ListItem
                  key={backup.path}
                  title={backupDateLabel(backup.createdAt)}
                  subtitle={sizeLabel(backup.size)}
                  right={busy === `remote:${backup.path}` ? '…' : 'Restaurer'}
                  onPress={busy ? undefined : () => void pickRemote(backup)}
                  last={i === list.length - 1}
                />
              ))}
            </Card>
          ) : null}
          {remoteError ? (
            <Text style={[theme.typography.caption, { color: theme.colors.danger }]}>
              {remoteError}
            </Text>
          ) : null}

          {changing ? (
            <ChangePassphrase
              busy={busy === 'change'}
              onCancel={() => setChanging(false)}
              onChange={(current, next) =>
                void run('change', async () => {
                  await changeMasterPassphrase(current, next);
                  setChanging(false);
                  return 'Phrase de passe changée. Les anciennes sauvegardes s’ouvrent avec l’ancienne phrase ou le code de récupération.';
                })
              }
            />
          ) : null}
        </>
      ) : null}

      {hasKey !== null && !recoveryCode ? (
        <Card
          title="Fichier"
          accent="lavender"
          flush
          footer="Le fichier .lifehub est chiffré : il se restaure avec ta phrase de passe ou ton code de récupération, sur n’importe quel appareil."
        >
          {pendingFile ? (
            <ListItem
              title={pendingFile.name}
              subtitle={sizeLabel(pendingFile.size)}
              right={
                <Button
                  label="Enregistrer"
                  size="sm"
                  onPress={() => {
                    const file = pendingFile;
                    setPendingFile(null);
                    shareFile(file).catch(() => downloadFile(file));
                  }}
                />
              }
            />
          ) : null}
          {hasKey ? (
            <>
              <ListItem
                title="Exporter une sauvegarde chiffrée"
                left={<Icon name="lock" size={18} color={theme.colors.textMuted} />}
                right={busy === 'export' ? '…' : undefined}
                onPress={busy ? undefined : () => void exportEncrypted()}
              />
              <ListItem
                title="Exporter en clair (JSON)"
                subtitle="Lisible par tous : à garder pour toi"
                left={<Icon name="data_object" size={18} color={theme.colors.textMuted} />}
                right={busy === 'plain' ? '…' : undefined}
                onPress={busy ? undefined : exportPlain}
              />
            </>
          ) : null}
          <ListItem
            title="Restaurer depuis un fichier"
            left={<Icon name="upload_file" size={18} color={theme.colors.textMuted} />}
            right={busy === 'import' ? '…' : undefined}
            onPress={busy ? undefined : () => void importFile()}
            last={!hasKey || changing}
          />
          {hasKey && !changing ? (
            <ListItem
              title="Changer de phrase de passe"
              left={<Icon name="key" size={18} color={theme.colors.textMuted} />}
              onPress={() => setChanging(true)}
              last
            />
          ) : null}
        </Card>
      ) : null}
    </Screen>
  );
}

function PassphraseSetup({ busy, onCreate }: { busy: boolean; onCreate: (p: string) => void }) {
  const [passphrase, setPassphrase] = useState('');
  const [again, setAgain] = useState('');
  const length = passphrase.trim().length;
  const mismatch = again.length > 0 && again !== passphrase;
  const valid = length >= MIN_PASSPHRASE_LENGTH && again === passphrase;
  return (
    <Card
      title="Sauvegarde chiffrée"
      accent="mint"
      footer="La phrase de passe chiffre tes sauvegardes et tes données sensibles. Elle ne quitte jamais l’appareil : si tu l’oublies, seul le code de récupération (affiché juste après) permet de tout retrouver."
    >
      <View style={styles.form}>
        <TextField
          label="Phrase de passe"
          value={passphrase}
          onChangeText={setPassphrase}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          hint={passphrase ? strengthHint(length) : 'Plusieurs mots, faciles à retenir pour toi.'}
        />
        <TextField
          label="Encore une fois"
          value={again}
          onChangeText={setAgain}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          error={mismatch ? 'Les deux saisies sont différentes.' : undefined}
          onSubmitEditing={() => valid && onCreate(passphrase)}
        />
        <Button
          label={busy ? 'Calcul de la clé…' : 'Créer la phrase de passe'}
          onPress={() => onCreate(passphrase)}
          disabled={!valid}
          loading={busy}
        />
      </View>
    </Card>
  );
}

function RecoveryCodeCard({ code, onDone }: { code: string; onDone: () => void }) {
  const theme = useTheme();
  const [noted, setNoted] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <Card
      title="Code de récupération"
      accent="coral"
      footer="Affiché une seule fois. Sans phrase de passe ni ce code, tes sauvegardes sont illisibles, même pour toi."
    >
      <View style={styles.form}>
        <Text style={[theme.typography.body, { color: theme.colors.text }]}>
          Note-le sur papier ou dans ton gestionnaire de mots de passe. Il remplace la phrase de
          passe si tu l’oublies.
        </Text>
        <Text
          selectable
          style={[
            styles.code,
            {
              color: theme.colors.text,
              backgroundColor: theme.accents.coral.soft,
              borderRadius: theme.radius.sm,
            },
          ]}
        >
          {code}
        </Text>
        <Button
          label={copied ? 'Copié' : 'Copier'}
          variant="secondary"
          size="sm"
          onPress={() => {
            navigator.clipboard.writeText(code).then(
              () => setCopied(true),
              () => setCopied(false),
            );
          }}
        />
        <Pressable
          onPress={() => setNoted((v) => !v)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: noted }}
          style={[styles.row, { gap: theme.spacing.sm }]}
        >
          <Icon
            name={noted ? 'check_box' : 'check_box_outline_blank'}
            size={22}
            color={noted ? theme.colors.primary : theme.colors.textMuted}
          />
          <Text style={[theme.typography.body, { color: theme.colors.text }]}>
            Je l’ai noté en lieu sûr
          </Text>
        </Pressable>
        <Button label="Terminé" onPress={onDone} disabled={!noted} />
      </View>
    </Card>
  );
}

function RestorePanel({
  prepared,
  busy,
  onCancel,
  onRestore,
}: {
  prepared: PreparedRestore;
  busy: boolean;
  onCancel: () => void;
  onRestore: (secret: string | undefined) => void;
}) {
  const theme = useTheme();
  const [secret, setSecret] = useState('');
  const ready = !prepared.needsSecret || secret.trim().length > 0;
  const submit = () => ready && onRestore(prepared.needsSecret ? secret : undefined);
  return (
    <Card
      title={`Restaurer la sauvegarde du ${backupDateLabel(prepared.header.createdAt)}`}
      accent="peach"
      footer="Toutes les données actuelles de cet appareil seront remplacées."
    >
      <View style={styles.form}>
        {prepared.needsSecret ? (
          <TextField
            label="Phrase de passe ou code de récupération"
            value={secret}
            onChangeText={setSecret}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
            onSubmitEditing={submit}
          />
        ) : (
          <Text style={[theme.typography.body, { color: theme.colors.text }]}>
            Cette sauvegarde utilise la clé déjà présente sur cet appareil : pas besoin de phrase de
            passe.
          </Text>
        )}
        <View style={[styles.row, { gap: theme.spacing.sm }]}>
          <Button
            label={busy ? 'Restauration…' : 'Restaurer'}
            onPress={submit}
            disabled={!ready}
            loading={busy}
          />
          <Button label="Annuler" variant="ghost" onPress={onCancel} disabled={busy} />
        </View>
      </View>
    </Card>
  );
}

function ChangePassphrase({
  busy,
  onCancel,
  onChange,
}: {
  busy: boolean;
  onCancel: () => void;
  onChange: (current: string, next: string) => void;
}) {
  const theme = useTheme();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const mismatch = again.length > 0 && again !== next;
  const valid = current.length > 0 && next.trim().length >= MIN_PASSPHRASE_LENGTH && again === next;
  return (
    <Card title="Changer de phrase de passe" accent="lavender">
      <View style={styles.form}>
        <TextField
          label="Phrase actuelle ou code de récupération"
          value={current}
          onChangeText={setCurrent}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
        />
        <TextField
          label="Nouvelle phrase de passe"
          value={next}
          onChangeText={setNext}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          hint={next ? strengthHint(next.trim().length) : undefined}
        />
        <TextField
          label="Encore une fois"
          value={again}
          onChangeText={setAgain}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          error={mismatch ? 'Les deux saisies sont différentes.' : undefined}
        />
        <View style={[styles.row, { gap: theme.spacing.sm }]}>
          <Button
            label={busy ? 'Calcul de la clé…' : 'Changer'}
            onPress={() => onChange(current, next)}
            disabled={!valid}
            loading={busy}
          />
          <Button label="Annuler" variant="ghost" onPress={onCancel} disabled={busy} />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  code: {
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: 1,
    padding: 12,
    textAlign: 'center',
  },
});
