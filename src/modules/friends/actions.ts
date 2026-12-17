/** Ouverture des liens de contact depuis la PWA. */

/**
 * mailto:/tel: : dans la même fenêtre (iOS ouvre Mail / Téléphone sans quitter l'appli).
 * https (WhatsApp, Instagram) : nouvel onglet, iOS ouvre l'appli si elle est installée.
 */
export function openContactUrl(url: string): void {
  if (/^(mailto|tel):/.test(url)) window.location.href = url;
  else window.open(url, '_blank', 'noopener,noreferrer');
}

/** Copie dans le presse-papiers (adresse postale…). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Confirmation native du navigateur (fonctionne aussi dans la PWA iOS). */
export function confirmAction(message: string): boolean {
  return typeof window !== 'undefined' && window.confirm(message);
}
