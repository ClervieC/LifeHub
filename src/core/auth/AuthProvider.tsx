/**
 * Compte connecté. Il faut se connecter la première fois sur un appareil ; ensuite le
 * compte est mémorisé localement et l'appli s'ouvre même hors ligne, jusqu'à la déconnexion.
 */
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';

import { activateSpace, LEGACY_SPACE, spaceFor, type AccountSpace } from './space';
import { accountFromUser, authConfigured, LOCAL_ACCOUNT, supabase, type Account } from './supabase';

const ACCOUNT_KEY = 'lifehub.account';

interface Session {
  account: Account;
  space: AccountSpace;
}

function spaceOf(account: Account): AccountSpace {
  // Mode local (sans Supabase) : les données d'avant les comptes, sans les « réserver ».
  return account.id === LOCAL_ACCOUNT.id
    ? { userId: account.id, ...LEGACY_SPACE }
    : spaceFor(account.id);
}

function readAccount(): Account | null {
  try {
    const value = JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? 'null') as Account | null;
    return value && typeof value.id === 'string' ? value : null;
  } catch {
    return null;
  }
}

/** Ouvre la session locale d'un compte (espace activé AVANT le rendu de l'appli). */
function open(account: Account): Session {
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
  const space = spaceOf(account);
  activateSpace(space);
  return { account, space };
}

function initialSession(): Session | null {
  const account = readAccount();
  if (!account) return null;
  // Un compte « local » ne survit pas à la configuration de Supabase.
  if (authConfigured && account.id === LOCAL_ACCOUNT.id) return null;
  return open(account);
}

interface AuthContextValue {
  account: Account;
  space: AccountSpace;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth doit être utilisé sous <AuthProvider> (compte connecté)');
  return value;
}

interface AuthProviderProps {
  /** Écran affiché tant que personne n'est connecté (onLocal : mode local sans Supabase). */
  signedOut: ComponentType<{ onLocal: () => void }>;
  children: (space: AccountSpace) => ReactNode;
}

export function AuthProvider({ signedOut: SignedOut, children }: AuthProviderProps) {
  const [session, setSession] = useState<Session | null>(initialSession);
  // Compte ouvert, lu par l'écouteur Supabase (qui ne voit pas l'état React à jour).
  const currentId = useRef<string | null>(session?.account.id ?? null);

  useEffect(() => {
    if (!authConfigured) return;
    const auth = supabase().auth;
    // Crée le client tout de suite : il échange le ?code= du retour Google.
    const { data } = auth.onAuthStateChange((event, s) => {
      if (s?.user) {
        const account = accountFromUser(s.user);
        if (currentId.current === account.id) {
          // Même compte : on met juste à jour nom / photo.
          localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
          setSession((prev) => (prev ? { ...prev, account } : prev));
        } else if (currentId.current) {
          // Autre compte (ne devrait pas arriver sans déconnexion) : on repart de zéro.
          localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
          window.location.replace('/');
        } else {
          currentId.current = account.id;
          setSession(open(account));
        }
        // Retire ?code=… de l'adresse après le retour de Google.
        if (/[?&]code=/.test(window.location.search)) {
          window.history.replaceState(null, '', window.location.pathname);
        }
      } else if (event === 'SIGNED_OUT') {
        localStorage.removeItem(ACCOUNT_KEY);
        activateSpace(null);
        currentId.current = null;
        setSession(null);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (!session) {
    const signInLocally = () => {
      currentId.current = LOCAL_ACCOUNT.id;
      setSession(open(LOCAL_ACCOUNT));
    };
    return <SignedOut onLocal={signInLocally} />;
  }

  async function signOut() {
    // Les notifications de cet appareil appartiennent au compte : on les coupe.
    try {
      const { disablePush } = await import('../notifications/push');
      await disablePush();
    } catch {
      // hors ligne : tant pis, le serveur oubliera l'abonnement expiré
    }
    if (authConfigured)
      await supabase()
        .auth.signOut({ scope: 'local' })
        .catch(() => null);
    localStorage.removeItem(ACCOUNT_KEY);
    activateSpace(null);
    // Rechargement : repart d'un état mémoire propre (base, clés, caches).
    window.location.replace('/');
  }

  return (
    <AuthContext.Provider value={{ account: session.account, space: session.space, signOut }}>
      {children(session.space)}
    </AuthContext.Provider>
  );
}
