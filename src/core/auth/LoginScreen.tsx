import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Logo, useTheme } from '../ui';
import { BRAND, DISPLAY_FONT } from '../ui/theme';
import { authConfigured, authErrorMessage, supabase } from './supabase';

type Step = { kind: 'start' } | { kind: 'code'; email: string };

/** Lien du mail : `<site>/?token_hash=…&type=email` (voir le modèle de mail dans CLAUDE.md). */
function readEmailLink(): { tokenHash: string; type: 'email' | 'signup' | 'magiclink' } | null {
  const params = new URLSearchParams(window.location.search);
  const tokenHash = params.get('token_hash');
  const type = params.get('type');
  if (!tokenHash || (type !== 'email' && type !== 'signup' && type !== 'magiclink')) return null;
  return { tokenHash, type };
}

/**
 * Connexion : Google, ou un mail contenant un lien ET un code à 6 chiffres. Sur iPhone, le
 * lien s'ouvre dans Safari et pas dans l'appli installée : là, on tape le code.
 * Le lien porte un token_hash (pas un ?code= PKCE) : il marche dans n'importe quel navigateur.
 */
export function LoginScreen({ onLocal }: { onLocal: () => void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<Step>({ kind: 'start' });
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'google' | 'email' | 'code' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [linking, setLinking] = useState(() => authConfigured && readEmailLink() !== null);

  // Arrivée par le lien du mail : on valide le jeton, AuthProvider prend la suite.
  useEffect(() => {
    const link = authConfigured ? readEmailLink() : null;
    if (!link) return;
    window.history.replaceState(null, '', window.location.pathname);
    supabase()
      .auth.verifyOtp({ token_hash: link.tokenHash, type: link.type })
      .then(({ error: e }) => {
        if (e) throw e;
      })
      .catch((e: unknown) => {
        setError(`${authErrorMessage(e)} Le lien a peut-être expiré : redemande un mail.`);
        setLinking(false);
      });
  }, []);

  async function run(kind: NonNullable<typeof busy>, action: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  // Redirection complète vers Google, puis retour sur l'appli (?code=… échangé par Supabase).
  const google = () =>
    run('google', async () => {
      const { error: e } = await supabase().auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
          queryParams: { prompt: 'select_account' },
        },
      });
      if (e) throw e;
    });

  const sendCode = (address = email.trim().toLowerCase()) =>
    run('email', async () => {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw new Error('Adresse mail invalide.');
      const { error: e } = await supabase().auth.signInWithOtp({
        email: address,
        options: { shouldCreateUser: true, emailRedirectTo: window.location.origin },
      });
      if (e) throw e;
      setStep({ kind: 'code', email: address });
      setCode('');
      setInfo(
        `Mail envoyé à ${address}. Clique sur « Se connecter » dans le mail, ou tape ici le code qu’il contient (dans l’appli iPhone, c’est le code).`,
      );
    });

  const verify = (email: string) =>
    run('code', async () => {
      const token = code.replace(/\D/g, '');
      if (token.length < 6) throw new Error('Le code fait 6 chiffres.');
      const { error: e } = await supabase().auth.verifyOtp({ email, token, type: 'email' });
      if (e) throw e;
      // La suite est gérée par AuthProvider (onAuthStateChange).
    });

  const input = [
    theme.typography.body,
    styles.input,
    {
      color: BRAND.navy,
      backgroundColor: '#FFFFFF',
      borderColor: '#E4D9CA',
      borderRadius: theme.radius.sm,
      paddingHorizontal: theme.spacing.md,
    },
  ];

  return (
    <ScrollView
      style={{ backgroundColor: BRAND.navy }}
      contentContainerStyle={[
        styles.page,
        { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 32 },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.hero}>
        <Logo size={96} />
        <Text style={styles.title}>Life Hub</Text>
        <Text style={styles.tagline}>Ton carnet de vie, rien que pour toi.</Text>
        <View style={styles.dots}>
          {[BRAND.coral, BRAND.yellow, BRAND.mint, BRAND.lavender, BRAND.peach].map((c) => (
            <View key={c} style={[styles.dot, { backgroundColor: c }]} />
          ))}
        </View>
      </View>

      <View style={[styles.card, { borderRadius: theme.radius.lg, gap: theme.spacing.md }]}>
        {!authConfigured ? (
          <>
            <Text style={styles.cardTitle}>Mode local</Text>
            <Text style={styles.muted}>
              Supabase n’est pas configuré dans ce build : pas de compte, les données restent dans
              ce navigateur.
            </Text>
            <Button label="Continuer sans compte" onPress={onLocal} />
          </>
        ) : linking ? (
          <>
            <Text style={styles.cardTitle}>Connexion…</Text>
            <Text style={styles.muted}>Vérification du lien reçu par mail.</Text>
          </>
        ) : step.kind === 'start' ? (
          <>
            <Text style={styles.cardTitle}>Connexion</Text>
            <Pressable
              onPress={() => void google()}
              disabled={busy !== null}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.google,
                { borderRadius: theme.radius.sm, opacity: pressed || busy ? 0.7 : 1 },
              ]}
            >
              <Text style={styles.googleG}>G</Text>
              <Text style={[theme.typography.bodyStrong, { color: BRAND.navy }]}>
                {busy === 'google' ? 'Ouverture de Google…' : 'Continuer avec Google'}
              </Text>
            </Pressable>

            <View style={styles.or}>
              <View style={styles.line} />
              <Text style={styles.muted}>ou par mail</Text>
              <View style={styles.line} />
            </View>

            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="ton@adresse.fr"
              placeholderTextColor="#8E8AA6"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              onSubmitEditing={() => void sendCode()}
              style={input}
            />
            <Button
              label="Recevoir un mail de connexion"
              variant="secondary"
              onPress={() => void sendCode()}
              loading={busy === 'email'}
              disabled={busy !== null || !email.trim()}
            />
          </>
        ) : (
          <>
            <Text style={styles.cardTitle}>Vérifie tes mails</Text>
            {info ? <Text style={styles.muted}>{info}</Text> : null}
            <TextInput
              value={code}
              onChangeText={setCode}
              placeholder="123456"
              placeholderTextColor="#8E8AA6"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={10}
              onSubmitEditing={() => void verify(step.email)}
              style={[input, styles.code]}
              autoFocus
            />
            <Button
              label="Se connecter"
              onPress={() => void verify(step.email)}
              loading={busy === 'code'}
              disabled={busy !== null}
            />
            <View style={styles.row}>
              <Button
                label="Renvoyer le mail"
                variant="ghost"
                size="sm"
                onPress={() => void sendCode(step.email)}
                disabled={busy !== null}
              />
              <Button
                label="Changer d’adresse"
                variant="ghost"
                size="sm"
                onPress={() => {
                  setStep({ kind: 'start' });
                  setInfo(null);
                  setError(null);
                }}
              />
            </View>
          </>
        )}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>

      <Text style={styles.footer}>
        Tes données restent sur cet appareil. Le compte sert seulement à te reconnaître.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, alignItems: 'center', paddingHorizontal: 20, gap: 28 },
  hero: { alignItems: 'center', gap: 10 },
  title: { fontFamily: DISPLAY_FONT, fontSize: 40, color: BRAND.cream, letterSpacing: -0.5 },
  tagline: { fontSize: 16, color: '#C9C6EE', textAlign: 'center' },
  dots: { flexDirection: 'row', gap: 6, marginTop: 4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  card: { width: '100%', maxWidth: 400, backgroundColor: BRAND.cream, padding: 20 },
  cardTitle: { fontFamily: DISPLAY_FONT, fontSize: 22, color: BRAND.navy },
  muted: { fontSize: 14, color: '#6F6B88' },
  google: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 48,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4D9CA',
  },
  googleG: { fontSize: 20, fontWeight: '700', color: '#4285F4' },
  or: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  line: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: '#D8CDBE' },
  input: { borderWidth: 1, minHeight: 48, paddingVertical: 10 },
  code: { fontSize: 24, letterSpacing: 8, textAlign: 'center' },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  error: { fontSize: 14, color: '#C8553D' },
  footer: { fontSize: 13, color: '#ABA8CB', textAlign: 'center', maxWidth: 360 },
});
