import type { DailyBar } from '../market-data.client.js';
import { MarketDataError } from '../market-data.error.js';
import { isRecord, parseJsonObject } from '../market-data.response.js';

const tradingDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function getTradingDate(timestamp: unknown): string {
  if (typeof timestamp !== 'string' || !/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$/.test(timestamp)) {
    throw new MarketDataError('INVALID_RESPONSE');
  }
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) {
    throw new MarketDataError('INVALID_RESPONSE');
  }
  return tradingDay.format(date);
}

function isPrice(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function parseBar(symbol: string, value: unknown): DailyBar {
  if (!isRecord(value)) {
    throw new MarketDataError('INVALID_RESPONSE');
  }
  const { o, h, l, c, v, t } = value;
  if (!isPrice(o) || !isPrice(h) || !isPrice(l) || !isPrice(c)) {
    throw new MarketDataError('INVALID_RESPONSE');
  }
  if (l < 0 || l > Math.min(o, c) || h < Math.max(o, c)) {
    throw new MarketDataError('INVALID_RESPONSE');
  }
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) {
    throw new MarketDataError('INVALID_RESPONSE');
  }
  return {
    symbol,
    tradingDate: getTradingDate(t),
    open: String(o),
    high: String(h),
    low: String(l),
    close: String(c),
    volume: String(v),
  };
}

// Validates one provider page and flattens bars grouped by ticker.
export function parseBarsPage(body: string): { bars: DailyBar[]; nextPageToken: string | null } {
  const payload = parseJsonObject(body);
  const token = payload.next_page_token;
  if (!isRecord(payload.bars) || (token !== null && (typeof token !== 'string' || !token.trim()))) {
    throw new MarketDataError('INVALID_RESPONSE');
  }

  const bars: DailyBar[] = [];
  for (const [symbol, rows] of Object.entries(payload.bars)) {
    if (!Array.isArray(rows)) {
      throw new MarketDataError('INVALID_RESPONSE');
    }
    for (const row of rows) {
      bars.push(parseBar(symbol, row));
    }
  }
  return { bars, nextPageToken: token };
}
