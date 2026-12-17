// Génère public/data/cities-v1.txt à partir des fichiers GeoNames (CC BY 4.0, https://www.geonames.org).
// Liste embarquée : l'autocomplétion de ville ne contacte aucun service tiers.
//
// 1. Télécharger https://download.geonames.org/export/dump/cities15000.zip (le décompresser)
//    et https://download.geonames.org/export/dump/admin1CodesASCII.txt
// 2. node scripts/build-cities.mjs <cities15000.txt> <admin1CodesASCII.txt>
//
// Format texte (mieux compressé que du JSON, ~440 Ko en brotli) :
// ligne 1 : fuseaux séparés par des tabulations ; ligne 2 : régions ;
// puis une ville par ligne, triées par population décroissante :
// nom, autres noms (« | »), pays, n° de région (ou vide), lat, lng, n° de fuseau.
// Autres noms : alphabet latin, seulement pour les villes de plus de 300 000 habitants (« Bucarest », « Londres »).
import fs from 'node:fs';

const [citiesFile, admin1File] = process.argv.slice(2);
if (!citiesFile || !admin1File) {
  console.error('Usage : node scripts/build-cities.mjs <cities15000.txt> <admin1CodesASCII.txt>');
  process.exit(1);
}

const ALT_MIN_POPULATION = 300_000;
// Un vrai nom : majuscule initiale, alphabet latin, pas un code (« BUH ») ni une translittération (« bkharst »).
const LATIN = /^[A-ZÀ-ÖØ-ÞĀ-ž][a-zß-öø-ÿĀ-ž' .-]*(?:[ -][A-Za-zÀ-ÖØ-öø-ÿĀ-ž' .-]+)*$/;
const normalize = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const admin1 = new Map();
for (const line of fs.readFileSync(admin1File, 'utf8').split('\n')) {
  const [code, name] = line.split('\t');
  if (code && name) admin1.set(code, name);
}

const timezones = [];
const regions = [];
const index = (list, value) => {
  let i = list.indexOf(value);
  if (i < 0) i = list.push(value) - 1;
  return i;
};

const rows = [];
for (const line of fs.readFileSync(citiesFile, 'utf8').split('\n')) {
  const f = line.split('\t');
  if (f.length < 18) continue;
  const [, name, , alternates, lat, lng, , , country, , admin1Code] = f;
  const population = Number(f[14]) || 0;
  const timezone = f[17];
  if (!timezone) continue;

  let alt = '';
  if (population >= ALT_MIN_POPULATION) {
    const seen = new Set([normalize(name)]);
    const names = [];
    for (const n of alternates.split(',')) {
      const key = normalize(n);
      if (n.length < 3 || n.length > 30 || n.includes(' ng ') || !LATIN.test(n) || seen.has(key))
        continue;
      seen.add(key);
      names.push(n);
    }
    alt = names.join('|');
  }

  const region = admin1.get(`${country}.${admin1Code}`) ?? '';
  rows.push({
    population,
    line: [
      name,
      alt,
      country,
      region ? index(regions, region) : '',
      Math.round(Number(lat) * 100) / 100,
      Math.round(Number(lng) * 100) / 100,
      index(timezones, timezone),
    ].join('\t'),
  });
}

rows.sort((a, b) => b.population - a.population);
fs.mkdirSync('public/data', { recursive: true });
const out = 'public/data/cities-v1.txt';
const text = [timezones.join('\t'), regions.join('\t'), ...rows.map((r) => r.line)].join('\n');
fs.writeFileSync(out, text);
console.log(`${rows.length} villes → ${out} (${Math.round(fs.statSync(out).size / 1024)} Ko)`);
