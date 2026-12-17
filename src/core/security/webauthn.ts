/**
 * Face ID / Touch ID / Windows Hello via WebAuthn (passkey « plateforme »).
 *
 * Il n'y a pas de serveur : la passkey sert uniquement de porte locale
 * (l'OS vérifie la biométrie, avec le code de l'appareil en secours).
 * Ce n'est PAS une protection cryptographique des données : celle-ci
 * viendra du chiffrement (étape 6).
 *
 * Safari exige un geste utilisateur (tap) avant chaque appel.
 */

export type AuthResult = { status: 'success' } | { status: 'failed'; message: string };

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(length));
}

export function toBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  const array = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (const byte of array) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Vrai si l'appareil a un authentificateur biométrique intégré utilisable. */
export async function isBiometricAvailable(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

function describeError(error: unknown): string {
  if (error instanceof DOMException && error.name === 'NotAllowedError') {
    return 'Authentification annulée.';
  }
  const name = error instanceof Error ? error.name : 'inconnue';
  return `Échec de l’authentification (${name}).`;
}

/**
 * Crée la passkey de l'appli. Renvoie son identifiant (base64url).
 * `userId` stable : sur iOS, réenregistrer avec le même identifiant remplace
 * l'ancienne passkey au lieu d'en accumuler.
 */
export async function registerCredential(
  userId: string,
): Promise<{ status: 'success'; credentialId: string } | { status: 'failed'; message: string }> {
  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: randomBytes(32),
        rp: { name: 'Life Hub' },
        user: { id: fromBase64Url(userId), name: 'life-hub', displayName: 'Life Hub' },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60_000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;
    if (!credential) return { status: 'failed', message: 'Aucune passkey créée.' };
    return { status: 'success', credentialId: toBase64Url(credential.rawId) };
  } catch (error) {
    return { status: 'failed', message: describeError(error) };
  }
}

/** Demande Face ID (ou équivalent) pour la passkey donnée. */
export async function verifyCredential(credentialId: string): Promise<AuthResult> {
  try {
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: randomBytes(32),
        allowCredentials: [{ type: 'public-key', id: fromBase64Url(credentialId) }],
        userVerification: 'required',
        timeout: 60_000,
      },
    });
    return assertion ? { status: 'success' } : { status: 'failed', message: 'Échec.' };
  } catch (error) {
    return { status: 'failed', message: describeError(error) };
  }
}
