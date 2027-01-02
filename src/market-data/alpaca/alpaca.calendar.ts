import { MarketDataError } from '../market-data.error.js';
import { isRecord, parseJson } from '../market-data.response.js';

const newYorkDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const newYorkTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/New_York',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// The free SIP feed requires an end time at least 15 minutes in the past.
export function sipCutoff(now: Date): Date {
  return new Date(now.getTime() - 15 * 60_000);
}

export function calendarWindow(now: Date): { start: string; end: string } {
  const end = newYorkDate.format(now);
  const start = new Date(`${end}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 14);
  return { start: start.toISOString().slice(0, 10), end };
}

// Compare New York wall times so early closes and daylight saving changes are respected.
export function latestCompletedSession(body: string, now: Date): string {
  const sessions = parseJson(body);
  if (!Array.isArray(sessions)) {
    throw new MarketDataError('INVALID_RESPONSE');
  }
  const cutoff = sipCutoff(now);
  const cutoffDate = newYorkDate.format(cutoff);
  const cutoffTime = newYorkTime.format(cutoff);
  let latest: string | undefined;
  for (const session of sessions) {
    if (!isRecord(session) || typeof session.date !== 'string' || !isCalendarDate(session.date)
        || typeof session.close !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(session.close)) {
      throw new MarketDataError('INVALID_RESPONSE');
    }
    const completed = session.date < cutoffDate ||
      (session.date === cutoffDate && session.close <= cutoffTime);
    if (completed && (!latest || session.date > latest)) {
      latest = session.date;
    }
  }
  if (!latest) {
    throw new MarketDataError('INVALID_RESPONSE');
  }
  return latest;
}
