import type { EventItem } from '../types/event';

import {
  defaultEnd,
  defaultStart,
  fromLocalInputValue,
  isPastEvent,
  partitionEvents,
  toLocalInputValue,
} from './eventDates';

const event = (id: string, startsAt: string, endsAt: string | null = null): EventItem => ({
  id,
  userId: 'u',
  title: id,
  description: null,
  startsAt,
  endsAt,
  locationName: null,
  latitude: null,
  longitude: null,
  imageUrl: null,
  createdAt: startsAt,
  updatedAt: startsAt,
});

const NOW = new Date('2030-06-15T12:00:00.000Z');

describe('local <-> ISO conversion', () => {
  it('round-trips through the local representation', () => {
    const iso = '2030-06-15T15:30:00.000Z';
    expect(fromLocalInputValue(toLocalInputValue(iso))).toBe(iso);
  });

  it('defaults start to the next full hour and end to one hour later', () => {
    const start = defaultStart(new Date(2030, 5, 15, 10, 25));
    expect(start).toBe('2030-06-15T11:00:00');
    expect(defaultEnd(start)).toBe('2030-06-15T12:00:00');
  });
});

describe('isPastEvent', () => {
  it('uses the end when there is one', () => {
    expect(isPastEvent(event('a', '2030-06-15T10:00:00Z', '2030-06-15T13:00:00Z'), NOW)).toBe(false);
  });
  it('uses the start when there is no end', () => {
    expect(isPastEvent(event('a', '2030-06-15T10:00:00Z'), NOW)).toBe(true);
  });
});

describe('partitionEvents', () => {
  it('orders upcoming soonest-first and past most-recent-first, comparing instants', () => {
    const { upcoming, past } = partitionEvents(
      [
        event('late', '2030-07-01T10:00:00+00:00'),
        event('old', '2030-01-01T10:00:00Z'),
        event('soon', '2030-06-16T10:00:00Z'),
        event('recent', '2030-06-01T10:00:00Z'),
      ],
      NOW,
    );
    expect(upcoming.map((e) => e.id)).toEqual(['soon', 'late']);
    expect(past.map((e) => e.id)).toEqual(['recent', 'old']);
  });
});
