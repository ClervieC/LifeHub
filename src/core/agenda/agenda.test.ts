import { describe, expect, it } from 'vitest';

import type { ReminderInput } from '../reminders/schedule';
import {
  advanceReminders,
  agendaSections,
  endOfMonth,
  expandAgenda,
  itemsIn,
  mergeItems,
  monthGrid,
  recurrenceLabel,
  shiftMonth,
  startOfWeek,
  toDeviceTime,
  type AgendaEvent,
} from './agenda';

const ev = (over: Partial<AgendaEvent> & { id: string; startAt: string }): AgendaEvent => ({
  title: over.id,
  allDay: over.startAt.length === 10,
  timezone: 'Europe/Bucharest',
  rrule: null,
  sourceModule: 'core',
  entityType: null,
  entityId: null,
  ...over,
});

const HERE = 'Europe/Bucharest';

describe('agenda', () => {
  it('développe les récurrences et trie : journées entières d’abord, puis par heure', () => {
    const items = expandAgenda(
      [
        ev({ id: 'dentiste', startAt: '2026-12-22T14:00' }),
        ev({ id: 'anniv', startAt: '1990-12-22', rrule: 'FREQ=YEARLY', sourceModule: 'friends' }),
        ev({ id: 'yoga', startAt: '2026-12-01T08:30', rrule: 'FREQ=WEEKLY' }),
        ev({ id: 'passé', startAt: '2026-11-01' }),
      ],
      '2026-12-18',
      '2026-12-31',
      HERE,
    );
    expect(items.map((i) => [i.date, i.time, i.event.id])).toEqual([
      ['2026-12-22', null, 'anniv'],
      ['2026-12-22', '08:30', 'yoga'],
      ['2026-12-22', '14:00', 'dentiste'],
      ['2026-12-29', '08:30', 'yoga'],
    ]);
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
  });

  it('fin de mois et 29 février conservés par la récurrence', () => {
    const items = expandAgenda(
      [
        ev({ id: 'loyer', startAt: '2027-01-31', rrule: 'FREQ=MONTHLY' }),
        ev({ id: 'bissextile', startAt: '2000-02-29', rrule: 'FREQ=YEARLY' }),
      ],
      '2027-02-01',
      '2027-03-31',
      HERE,
    );
    expect(items.map((i) => [i.event.id, i.date])).toEqual([
      ['bissextile', '2027-02-28'],
      ['loyer', '2027-02-28'],
      ['loyer', '2027-03-31'],
    ]);
  });

  it('heure convertie dans le fuseau de l’appareil (et le jour avec)', () => {
    expect(
      toDeviceTime('2026-12-20T18:00', { allDay: false, timezone: 'America/Toronto' }, HERE),
    ).toEqual({ date: '2026-12-21', time: '01:00' });
    expect(toDeviceTime('2026-12-20', { allDay: true, timezone: 'America/Toronto' }, HERE)).toEqual(
      { date: '2026-12-20', time: null },
    );
    // L'événement de Montréal du 31 au soir tombe le 1er ici : il entre dans la période.
    const items = expandAgenda(
      [ev({ id: 'mtl', startAt: '2026-12-31T20:00', timezone: 'America/Toronto' })],
      '2027-01-01',
      '2027-01-01',
      HERE,
    );
    expect(items.map((i) => [i.date, i.time])).toEqual([['2027-01-01', '03:00']]);
  });

  it('rappels en avance (J-7), sans doublon matin/après-midi ni rappel du jour J', () => {
    const anniv = ev({
      id: 'anniv',
      title: 'Anniversaire de Zoé',
      startAt: '1990-12-24',
      rrule: 'FREQ=YEARLY',
    });
    const r = (id: string, offsetDays: number, slot: 'morning' | 'afternoon'): ReminderInput => ({
      reminderId: id,
      eventId: 'anniv',
      title: anniv.title,
      startAt: anniv.startAt,
      rrule: anniv.rrule,
      offsetDays,
      slot,
    });
    const items = advanceReminders(
      [anniv],
      [r('a', 7, 'morning'), r('b', 7, 'afternoon'), r('c', 0, 'morning'), r('x', 3, 'morning')],
      '2026-12-17',
      '2026-12-17',
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      date: '2026-12-17',
      advance: { daysBefore: 7, occurrence: '2026-12-24' },
    });
    const merged = mergeItems(items, expandAgenda([anniv], '2026-12-17', '2026-12-24', HERE));
    expect(merged.map((i) => [i.date, !!i.advance])).toEqual([
      ['2026-12-17', true],
      ['2026-12-24', false],
    ]);
  });
});

describe('sections Aujourd’hui / semaine / mois', () => {
  it('semaine du lundi au dimanche, fin de mois', () => {
    expect(startOfWeek('2026-12-18')).toBe('2026-12-14'); // vendredi → lundi
    expect(startOfWeek('2026-12-20')).toBe('2026-12-14'); // dimanche
    expect(startOfWeek('2026-12-21')).toBe('2026-12-21'); // lundi
    expect(endOfMonth('2027-02-10')).toBe('2027-02-28');
    expect(endOfMonth('2028-02-10')).toBe('2028-02-29');
  });

  it('découpage sans recouvrement, complété jusqu’à 30 jours', () => {
    expect(agendaSections('2026-12-18')).toEqual([
      { id: 'today', title: 'Aujourd’hui', from: '2026-12-18', to: '2026-12-18' },
      { id: 'week', title: 'Cette semaine', from: '2026-12-19', to: '2026-12-20' },
      { id: 'month', title: 'Ce mois-ci', from: '2026-12-21', to: '2026-12-31' },
      { id: 'later', title: 'Le mois prochain', from: '2027-01-01', to: '2027-01-17' },
    ]);
    // Un dimanche : pas de « Cette semaine ».
    expect(agendaSections('2026-12-20').map((s) => s.id)).toEqual(['today', 'month', 'later']);
    // Dernière semaine du mois qui déborde : pas de « Ce mois-ci ».
    expect(agendaSections('2026-12-29').map((s) => [s.id, s.from, s.to])).toEqual([
      ['today', '2026-12-29', '2026-12-29'],
      ['week', '2026-12-30', '2027-01-03'],
      ['later', '2027-01-04', '2027-01-28'],
    ]);
  });

  it('chaque élément tombe dans une seule section', () => {
    const items = expandAgenda(
      [ev({ id: 'quotidien', startAt: '2026-01-01', rrule: 'FREQ=DAILY' })],
      '2026-12-18',
      '2027-01-17',
      HERE,
    );
    const sections = agendaSections('2026-12-18');
    expect(sections.reduce((n, s) => n + itemsIn(items, s).length, 0)).toBe(items.length);
  });
});

describe('calendrier mensuel', () => {
  it('semaines complètes du lundi au dimanche', () => {
    const grid = monthGrid('2026-12-18');
    expect(grid).toHaveLength(5);
    expect(grid[0]![0]).toBe('2026-11-30');
    expect(grid.at(-1)!.at(-1)).toBe('2027-01-03');
    expect(monthGrid('2027-02-01')).toHaveLength(4); // février 2027 commence un lundi
  });

  it('change de mois et d’année', () => {
    expect(shiftMonth('2026-12-18', 1)).toBe('2027-01-01');
    expect(shiftMonth('2026-01-31', -1)).toBe('2025-12-01');
    expect(shiftMonth('2026-12-18', -12)).toBe('2025-12-01');
  });

  it('libellés de récurrence', () => {
    expect(recurrenceLabel(null)).toBeNull();
    expect(recurrenceLabel('FREQ=YEARLY')).toBe('Tous les ans');
    expect(recurrenceLabel('FREQ=WEEKLY;INTERVAL=2')).toBe('Toutes les 2 semaines');
  });
});
