import { describe, expect, it } from 'vitest';

import { buildDigests, remindersBetween, type ReminderInput } from './schedule';

const birthday = (
  offsetDays: number,
  slot: 'morning' | 'afternoon' = 'morning',
): ReminderInput => ({
  reminderId: `r${offsetDays}${slot}`,
  eventId: 'lea',
  title: 'Anniversaire de Léa',
  startAt: '1994-06-12',
  rrule: 'FREQ=YEARLY',
  offsetDays,
  slot,
});

describe('calcul des rappels', () => {
  it('rappel J-7 et jour J d’un anniversaire', () => {
    const due = remindersBetween([birthday(7), birthday(0)], '2026-06-01', '2026-06-30');
    expect(due.map((d) => [d.day, d.daysBefore])).toEqual([
      ['2026-06-05', 7],
      ['2026-06-12', 0],
    ]);
  });

  it('un rappel J-7 tombe dans la fenêtre même si l’occurrence est après', () => {
    const due = remindersBetween([birthday(7)], '2026-06-01', '2026-06-07');
    expect(due).toHaveLength(1);
    expect(due[0]!.occurrence).toBe('2026-06-12');
  });

  it('rappel qui traverse la fin d’année', () => {
    const newYear: ReminderInput = {
      ...birthday(3),
      title: 'Nouvel an',
      startAt: '2020-01-01',
    };
    const due = remindersBetween([newYear], '2026-12-25', '2026-12-31');
    expect(due.map((d) => d.day)).toEqual(['2026-12-29']);
  });

  it('rappel d’un 29 février les années non bissextiles', () => {
    const leap: ReminderInput = { ...birthday(0), startAt: '2000-02-29' };
    expect(remindersBetween([leap], '2027-02-01', '2027-03-31').map((d) => d.day)).toEqual([
      '2027-02-28',
    ]);
  });

  it('trie par jour puis créneau (matin avant après-midi)', () => {
    const due = remindersBetween(
      [birthday(0, 'afternoon'), { ...birthday(0), eventId: 'x', title: 'Zoé' }],
      '2026-06-12',
      '2026-06-12',
    );
    expect(due.map((d) => [d.slot, d.title])).toEqual([
      ['morning', 'Zoé'],
      ['afternoon', 'Anniversaire de Léa'],
    ]);
  });

  it('un rappel au décalage négatif est traité comme le jour même', () => {
    expect(remindersBetween([birthday(-3)], '2026-06-12', '2026-06-12')).toHaveLength(1);
  });
});

describe('notifications par créneau', () => {
  it('une seule notification par (jour, créneau)', () => {
    const due = remindersBetween(
      [
        birthday(0),
        {
          ...birthday(0),
          reminderId: 'loyer',
          eventId: 'loyer',
          title: 'Loyer',
          startAt: '2026-01-12',
          rrule: 'FREQ=MONTHLY',
        },
      ],
      '2026-06-12',
      '2026-06-12',
    );
    const digests = buildDigests(due);
    expect(digests).toHaveLength(1);
    expect(digests[0]).toMatchObject({ day: '2026-06-12', slot: 'morning', count: 2 });
    expect(digests[0]!.title).toBe('2 rappels ce matin');
    expect(digests[0]!.body).toContain('• Loyer (aujourd’hui)');
  });

  it('notification simple pour un seul rappel', () => {
    const [digest] = buildDigests(remindersBetween([birthday(7)], '2026-06-05', '2026-06-05'));
    expect(digest!.title).toBe('Rappel : Anniversaire de Léa');
    expect(digest!.body).toBe('Anniversaire de Léa, dans 7 jours.');
  });

  it('deux rappels du même événement au même créneau ne comptent qu’une fois', () => {
    const due = remindersBetween(
      [birthday(0), { ...birthday(0), reminderId: 'doublon' }],
      '2026-06-12',
      '2026-06-12',
    );
    expect(buildDigests(due)[0]!.count).toBe(1);
  });
});
