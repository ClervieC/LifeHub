/**
 * Fichiers côté navigateur (PWA) : choisir un fichier, lire du texte, réduire une photo.
 * À appeler depuis un tap : Safari n'ouvre le sélecteur que pendant un geste.
 */

/** Ouvre le sélecteur de fichiers. Résout [] si on annule. */
export function pickFiles(accept: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.style.display = 'none';
    let done = false;
    const finish = (files: File[]) => {
      if (done) return;
      done = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => finish(Array.from(input.files ?? [])));
    input.addEventListener('cancel', () => finish([]));
    document.body.appendChild(input);
    input.click();
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image illisible'));
    img.src = src;
  });
}

/**
 * Photo carrée réduite (recadrée au centre), en JPEG data URL : quelques dizaines de Ko,
 * stockée directement dans la base (pas de fichier à part à sauvegarder).
 */
export async function squareThumbnail(source: Blob | string, size = 256): Promise<string> {
  const url = typeof source === 'string' ? source : URL.createObjectURL(source);
  try {
    const img = await loadImage(url);
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas indisponible');
    ctx.drawImage(
      img,
      (img.naturalWidth - side) / 2,
      (img.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      size,
      size,
    );
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    if (typeof source !== 'string') URL.revokeObjectURL(url);
  }
}

/** Fichier prêt à être enregistré (sauvegarde, export). */
export function makeFile(content: BlobPart, name: string, type: string): File {
  return new File([content], name, { type });
}

/**
 * Feuille de partage du système (iPhone : « Enregistrer dans Fichiers ») sur les écrans
 * tactiles qui savent partager des fichiers ; ailleurs, un téléchargement suffit.
 * Le partage exige un tap récent : appeler shareFile directement depuis un bouton.
 */
export function canShareFile(file: File): boolean {
  return (
    window.matchMedia('(pointer: coarse)').matches &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  );
}

export async function shareFile(file: File): Promise<void> {
  try {
    await navigator.share({ files: [file] });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return; // annulé
    throw error;
  }
}

/** Téléchargement classique (ordinateur). */
export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
