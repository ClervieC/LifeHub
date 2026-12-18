import { describe, expect, it } from 'vitest';

import { parseQuickAdd } from './parse';

// Vendredi 18 décembre 2026
const TODAY = '2026-12-18';
const p = (text: string, today = TODAY) => parseQuickAdd(text, today);

describe('ajout rapide', () => {
  it('sans date : aujourd’hui, journée entière', () => {
    expect(p('Appeler maman')).toEqual({
      title: 'Appeler maman',
      date: TODAY,
      time: null,
      dateFound: false,
    });
    expect(p('   ')).toBeNull();
  });

  it('mots relatifs', () => {
    expect(p('appeler maman demain')).toMatchObject({ title: 'Appeler maman', date: '2026-12-19' });
    expect(p('Courses après-demain')).toMatchObject({ title: 'Courses', date: '2026-12-20' });
    expect(p('Courses apres-demain')).toMatchObject({ date: '2026-12-20' });
    expect(p('Film ce soir 21h')).toMatchObject({ title: 'Film', date: TODAY, time: '21:00' });
    expect(p('Pharmacie aujourd’hui')).toMatchObject({ title: 'Pharmacie', date: TODAY });
    expect(p('Vaccin dans 3 jours')).toMatchObject({ title: 'Vaccin', date: '2026-12-21' });
    expect(p('Bilan dans 2 semaines')).toMatchObject({ title: 'Bilan', date: '2027-01-01' });
  });

  it('jours de la semaine : le prochain, jamais aujourd’hui', () => {
    expect(p('Dentiste mardi 14h')).toEqual({
      title: 'Dentiste',
      date: '2026-12-22',
      time: '14:00',
      dateFound: true,
    });
    expect(p('Yoga samedi')).toMatchObject({ date: '2026-12-19' });
    expect(p('Réunion vendredi')).toMatchObject({ date: '2026-12-25' });
    expect(p('Réunion lundi prochain à 9h30')).toMatchObject({
      title: 'Réunion',
      date: '2026-12-21',
      time: '09:30',
    });
  });

  it('dates numériques et en toutes lettres, l’an prochain si passées', () => {
    expect(p('Visite 24/12')).toMatchObject({ title: 'Visite', date: '2026-12-24' });
    expect(p('Visite 10/12')).toMatchObject({ date: '2027-12-10' });
    expect(p('Visite le 3/1/2027')).toMatchObject({ title: 'Visite', date: '2027-01-03' });
    expect(p('Resto le 3 janvier 20h30')).toEqual({
      title: 'Resto',
      date: '2027-01-03',
      time: '20:30',
      dateFound: true,
    });
    expect(p('Concert 1er février 2028')).toMatchObject({ title: 'Concert', date: '2028-02-01' });
    expect(p('Noël 25 déc.')).toMatchObject({ title: 'Noël', date: '2026-12-25' });
    expect(p('Impôts 31 août')).toMatchObject({ date: '2027-08-31' });
  });

  it('« le 24 » : ce mois-ci ou le suivant', () => {
    expect(p('Loyer le 28')).toMatchObject({ title: 'Loyer', date: '2026-12-28' });
    expect(p('Loyer le 5')).toMatchObject({ date: '2027-01-05' });
    expect(p('Loyer le 31', '2027-02-10')).toMatchObject({ date: '2027-03-31' });
  });

  it('dates impossibles ignorées (restent dans le titre)', () => {
    expect(p('Truc 31/02')).toMatchObject({ title: 'Truc 31/02', dateFound: false });
    expect(p('Fête 29/02', '2027-03-01')).toMatchObject({ date: '2028-02-29' });
  });

  it('heures', () => {
    expect(p('Call 9h')).toMatchObject({ title: 'Call', time: '09:00' });
    expect(p('Call 14:05 demain')).toMatchObject({ time: '14:05', date: '2026-12-19' });
    expect(p('Call 25h')).toMatchObject({ title: 'Call 25h', time: null });
  });

  it('ne coupe pas les mots qui contiennent un jour ou un mois', () => {
    expect(p('Acheter des marshmallows')).toMatchObject({
      title: 'Acheter des marshmallows',
      dateFound: false,
    });
    expect(p('Lire Demain des chiens')).toMatchObject({ date: '2026-12-19' });
    expect(p('Mardigras')).toMatchObject({ title: 'Mardigras', dateFound: false });
  });
});
