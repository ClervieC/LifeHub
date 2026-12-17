/**
 * Lecture de fichiers vCard (.vcf), versions 2.1, 3.0 et 4.0.
 * Sur iPhone : Contacts › un contact › Partager le contact › Enregistrer dans Fichiers.
 * Seuls les champs utiles à une fiche Amis sont lus.
 */
import type { Birthday, ContactInput } from './model';

export interface ImportedContact {
  firstName: string;
  lastName: string;
  nickname: string;
  birthday: Birthday | null;
  contacts: ContactInput[];
  /** Adresse postale sur plusieurs lignes. */
  address: string;
  city: string;
  country: string;
  /** data:image/…;base64,… */
  photo: string | null;
  note: string;
}

interface Property {
  name: string;
  params: Record<string, string[]>;
  value: string;
}

/** Recolle les lignes repliées (RFC 6350 : une ligne qui commence par un espace continue la précédente). */
function unfold(text: string): string[] {
  const lines: string[] = [];
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (/^[ \t]/.test(raw) && lines.length > 0) lines[lines.length - 1] += raw.slice(1);
    else if (lines.length > 0 && /=$/.test(lines[lines.length - 1]!) && isQpContinuation(lines))
      lines[lines.length - 1] = lines[lines.length - 1]!.slice(0, -1) + raw;
    else lines.push(raw);
  }
  return lines;
}

/** vCard 2.1 (Android) : en quoted-printable, un « = » final continue la ligne. */
function isQpContinuation(lines: string[]): boolean {
  return /ENCODING=QUOTED-PRINTABLE/i.test(lines[lines.length - 1]!.split(':')[0]!);
}

function parseLine(line: string): Property | null {
  const colon = line.indexOf(':');
  if (colon < 0) return null;
  const [rawName, ...rawParams] = line.slice(0, colon).split(';');
  // « item1.TEL » (groupes Apple) → « TEL »
  const name = rawName!.replace(/^[^.]+\./, '').toUpperCase();
  const params: Record<string, string[]> = {};
  for (const p of rawParams) {
    const eq = p.indexOf('=');
    // vCard 2.1 : « TEL;CELL:… » (paramètre sans nom = TYPE)
    const key = eq < 0 ? 'TYPE' : p.slice(0, eq).toUpperCase();
    const values = (eq < 0 ? p : p.slice(eq + 1))
      .replace(/^"|"$/g, '')
      .split(',')
      .map((v) => v.toLowerCase());
    params[key] = [...(params[key] ?? []), ...values];
  }
  return { name, params, value: line.slice(colon + 1) };
}

function decodeQuotedPrintable(value: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '=' && /^[0-9A-F]{2}$/i.test(value.slice(i + 1, i + 3))) {
      bytes.push(parseInt(value.slice(i + 1, i + 3), 16));
      i += 2;
    } else bytes.push(value.charCodeAt(i));
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

/** Découpe une valeur structurée sur « ; » (ou « , ») non échappés, puis retire les échappements. */
function splitValue(value: string, separator = ';'): string[] {
  const parts: string[] = [];
  let current = '';
  for (let i = 0; i < value.length; i++) {
    const c = value[i]!;
    if (c === '\\' && i + 1 < value.length) {
      const next = value[++i]!;
      current += next === 'n' || next === 'N' ? '\n' : next;
    } else if (c === separator) {
      parts.push(current);
      current = '';
    } else current += c;
  }
  parts.push(current);
  return parts.map((p) => p.trim());
}

function decoded(p: Property): string {
  return p.params.ENCODING?.includes('quoted-printable') ? decodeQuotedPrintable(p.value) : p.value;
}

/** Valeur simple (échappements retirés, « ; » gardés). */
function text(p: Property): string {
  return splitValue(decoded(p), '\u0000')[0]!;
}

/** Valeur structurée (N, ADR) découpée sur « ; ». */
function parts(p: Property): string[] {
  return splitValue(decoded(p));
}

/**
 * Date d'anniversaire : « 1990-05-12 », « 19900512 », « --05-12 », « --0512 »,
 * et l'année fictive 1604 d'Apple (X-APPLE-OMIT-YEAR) = année inconnue.
 */
export function parseVCardDate(value: string): Birthday | null {
  const v = value.trim().split('T')[0]!;
  const full = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(v);
  const noYear = /^--(\d{2})-?(\d{2})$/.exec(v);
  if (!full && !noYear) return null;
  const year = full ? Number(full[1]) : null;
  return {
    day: Number(full ? full[3] : noYear![2]),
    month: Number(full ? full[2] : noYear![1]),
    year: year === null || year === 1604 || year < 1900 ? null : year,
  };
}

function photo(p: Property): string | null {
  if (p.value.startsWith('data:image/')) return p.value;
  const isBase64 = p.params.ENCODING?.some((e) => e === 'b' || e === 'base64');
  if (!isBase64) return null;
  const type = p.params.TYPE?.find((t) => /^(jpe?g|png|gif)$/.test(t)) ?? 'jpeg';
  return `data:image/${type === 'jpg' ? 'jpeg' : type};base64,${p.value.replace(/\s/g, '')}`;
}

function socialType(p: Property): 'instagram' | 'discord' | null {
  const haystack = [...(p.params.TYPE ?? []), p.value.toLowerCase()].join(' ');
  if (haystack.includes('instagram')) return 'instagram';
  if (haystack.includes('discord')) return 'discord';
  return null;
}

function toContact(props: Property[]): ImportedContact {
  const contact: ImportedContact = {
    firstName: '',
    lastName: '',
    nickname: '',
    birthday: null,
    contacts: [],
    address: '',
    city: '',
    country: '',
    photo: null,
    note: '',
  };
  let fullName = '';
  const add = (c: ContactInput) => {
    if (!c.value || contact.contacts.some((x) => x.type === c.type && x.value === c.value)) return;
    contact.contacts.push(c);
  };

  for (const p of props) {
    const preferred = !!p.params.TYPE?.includes('pref') || p.params.PREF !== undefined;
    switch (p.name) {
      case 'N': {
        const [last = '', first = ''] = parts(p);
        contact.lastName = last;
        contact.firstName = first;
        break;
      }
      case 'FN':
        fullName = text(p);
        break;
      case 'NICKNAME':
        contact.nickname = splitValue(text(p), ',')[0] ?? '';
        break;
      case 'BDAY':
        contact.birthday = parseVCardDate(text(p));
        break;
      case 'TEL':
        add({ type: 'phone', value: text(p).replace(/^tel:/i, ''), preferred });
        break;
      case 'EMAIL':
        add({ type: 'email', value: text(p).replace(/^mailto:/i, ''), preferred });
        break;
      case 'X-SOCIALPROFILE':
      case 'IMPP':
      case 'URL': {
        const type = socialType(p);
        const value = text(p);
        if (type === 'instagram') {
          const handle =
            /instagram\.com\/([A-Za-z0-9._]+)/i.exec(value)?.[1] ?? p.params['X-USER']?.[0];
          if (handle) add({ type, value: `@${handle}`, preferred: false });
        } else if (type === 'discord')
          add({ type, value: value.replace(/^[^:]+:/, ''), preferred: false });
        else if (p.name === 'URL') add({ type: 'other', value, preferred: false });
        break;
      }
      case 'ADR': {
        if (contact.address) break;
        // ;;rue;ville;région;code postal;pays
        const [, extended = '', street = '', city = '', region = '', postal = '', country = ''] =
          parts(p);
        contact.city = city;
        contact.country = country;
        contact.address = [
          street,
          extended,
          [postal, city].filter(Boolean).join(' '),
          region,
          country,
        ]
          .filter(Boolean)
          .join('\n');
        break;
      }
      case 'PHOTO':
        contact.photo ??= photo(p);
        break;
      case 'NOTE':
        contact.note = text(p);
        break;
    }
  }

  if (!contact.firstName && !contact.lastName && fullName) {
    const [first = '', ...rest] = fullName.split(/\s+/);
    contact.firstName = first;
    contact.lastName = rest.join(' ');
  }
  if (!contact.firstName && contact.lastName) {
    contact.firstName = contact.lastName;
    contact.lastName = '';
  }
  // Un seul contact préféré : le premier marqué, sinon le premier téléphone.
  const firstPreferred = contact.contacts.findIndex((c) => c.preferred);
  contact.contacts.forEach((c, i) => (c.preferred = i === Math.max(firstPreferred, 0)));
  return contact;
}

/** Contact renvoyé par l'API Contact Picker (Chrome Android ; absente de Safari iOS). */
export interface PickedContact {
  name?: string[];
  email?: string[];
  tel?: string[];
  address?: {
    addressLine?: string[];
    city?: string;
    postalCode?: string;
    region?: string;
    country?: string;
  }[];
}

export function fromPickedContact(picked: PickedContact): ImportedContact | null {
  const [first = '', ...rest] = (picked.name?.[0] ?? '').trim().split(/\s+/);
  if (!first) return null;
  const a = picked.address?.[0];
  const contacts: ContactInput[] = [
    ...(picked.tel ?? []).map((value) => ({ type: 'phone' as const, value, preferred: false })),
    ...(picked.email ?? []).map((value) => ({ type: 'email' as const, value, preferred: false })),
  ].filter((c) => c.value.trim());
  if (contacts[0]) contacts[0].preferred = true;
  return {
    firstName: first,
    lastName: rest.join(' '),
    nickname: '',
    birthday: null,
    contacts,
    address: a
      ? [
          ...(a.addressLine ?? []),
          [a.postalCode, a.city].filter(Boolean).join(' '),
          a.region,
          a.country,
        ]
          .filter(Boolean)
          .join('\n')
      : '',
    city: a?.city ?? '',
    country: a?.country ?? '',
    photo: null,
    note: '',
  };
}

/** Toutes les fiches d'un fichier .vcf (un fichier peut en contenir plusieurs). */
export function parseVCards(input: string): ImportedContact[] {
  const out: ImportedContact[] = [];
  let current: Property[] | null = null;
  for (const line of unfold(input)) {
    const trimmed = line.trim();
    if (/^BEGIN:VCARD$/i.test(trimmed)) current = [];
    else if (/^END:VCARD$/i.test(trimmed)) {
      if (current) {
        const contact = toContact(current);
        if (contact.firstName) out.push(contact);
      }
      current = null;
    } else if (current) {
      const p = parseLine(line);
      if (p) current.push(p);
    }
  }
  return out;
}
