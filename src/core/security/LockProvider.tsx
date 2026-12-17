import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { useTheme } from '../ui/theme';
import { LockScreen } from './LockScreen';
import {
  readLockSettings,
  shouldRelock,
  writeLockSettings,
  type LockSettings,
} from './lockSettings';
import {
  isBiometricAvailable,
  randomBytes,
  registerCredential,
  toBase64Url,
  verifyCredential,
} from './webauthn';

type ActionResult = { ok: true } | { ok: false; message: string };

interface LockContextValue {
  settings: LockSettings;
  /** null tant que la détection n'est pas finie. */
  biometricAvailable: boolean | null;
  /** Active (crée la passkey) ou désactive le verrou. Demande Face ID. */
  setEnabled: (enabled: boolean) => Promise<ActionResult>;
  /** Change le délai de reverrouillage. Demande Face ID. */
  setDelay: (delayMs: number) => Promise<ActionResult>;
}

const LockContext = createContext<LockContextValue | null>(null);

export function useLock(): LockContextValue {
  const ctx = useContext(LockContext);
  if (!ctx) throw new Error('useLock doit être utilisé sous <LockProvider>');
  return ctx;
}

/**
 * Verrou de l'appli (WebAuthn). Les écrans restent montés sous un calque
 * opaque pour ne pas perdre l'état de navigation au reverrouillage.
 * Pas de demande automatique au lancement : Safari exige un tap.
 */
export function LockProvider({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const [settings, setSettings] = useState(readLockSettings);
  const [locked, setLocked] = useState(settings.enabled);
  const [appActive, setAppActive] = useState(AppState.currentState !== 'background');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState<boolean | null>(null);

  // Copie lisible depuis le listener AppState ; mise à jour seulement dans save().
  const settingsRef = useRef(settings);
  const backgroundedAt = useRef<number | null>(null);

  useEffect(() => {
    void isBiometricAvailable().then(setBiometricAvailable);
  }, []);

  useEffect(() => {
    // Sur le web, AppState suit document.visibilityState.
    const sub = AppState.addEventListener('change', (state) => {
      setAppActive(state !== 'background');
      if (state === 'background') {
        backgroundedAt.current = Date.now();
      } else if (state === 'active') {
        if (shouldRelock(settingsRef.current, backgroundedAt.current, Date.now())) {
          setError(null);
          setLocked(true);
        }
        backgroundedAt.current = null;
      }
    });
    return () => sub.remove();
  }, []);

  const save = useCallback((next: LockSettings) => {
    writeLockSettings(next);
    settingsRef.current = next;
    setSettings(next);
  }, []);

  const unlock = useCallback(async () => {
    const { credentialId } = settingsRef.current;
    if (!credentialId) {
      setLocked(false);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await verifyCredential(credentialId);
    setBusy(false);
    if (result.status === 'success') setLocked(false);
    else setError(result.message);
  }, []);

  const setEnabled = useCallback(
    async (enabled: boolean): Promise<ActionResult> => {
      const current = settingsRef.current;
      if (!enabled) {
        if (current.credentialId) {
          const result = await verifyCredential(current.credentialId);
          if (result.status === 'failed') return { ok: false, message: result.message };
        }
        save({ ...current, enabled: false });
        return { ok: true };
      }
      // Activation : (re)crée la passkey. Le userId stable remplace l'ancienne sur iOS.
      const userId = current.userId ?? toBase64Url(randomBytes(16));
      const result = await registerCredential(userId);
      if (result.status === 'failed') return { ok: false, message: result.message };
      save({ ...current, enabled: true, credentialId: result.credentialId, userId });
      return { ok: true };
    },
    [save],
  );

  const setDelay = useCallback(
    async (delayMs: number): Promise<ActionResult> => {
      const current = settingsRef.current;
      if (current.credentialId) {
        const result = await verifyCredential(current.credentialId);
        if (result.status === 'failed') return { ok: false, message: result.message };
      }
      save({ ...current, delayMs });
      return { ok: true };
    },
    [save],
  );

  const value = useMemo(
    () => ({ settings, biometricAvailable, setEnabled, setDelay }),
    [settings, biometricAvailable, setEnabled, setDelay],
  );

  // Calque de confidentialité : masque le contenu quand l'appli passe en arrière-plan.
  const showCover = settings.enabled && !appActive && !locked;

  return (
    <LockContext.Provider value={value}>
      <View
        style={styles.flex}
        accessibilityElementsHidden={locked}
        importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}
      >
        {children}
      </View>
      {locked ? (
        <View style={StyleSheet.absoluteFill}>
          <LockScreen error={error} busy={busy} onUnlock={unlock} />
        </View>
      ) : null}
      {showCover ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.background }]} />
      ) : null}
    </LockContext.Provider>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
