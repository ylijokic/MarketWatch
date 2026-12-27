import type { StockMatch } from '../market-data.client.js';
import { MarketDataError } from '../market-data.error.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readField(match: Record<string, unknown>, key: string): string {
  const value = match[key];
  if (typeof value !== 'string' || !value.trim()) {
    throw new MarketDataError('INVALID_RESPONSE');
  }
  return value;
}

// Checks for provider errors and maps valid search results to US stocks and ETFs.
export function parseSearchResponse(body: string): StockMatch[] {
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new MarketDataError('INVALID_RESPONSE');
  }

  if (!isRecord(payload)) {
    throw new MarketDataError('INVALID_RESPONSE');
  }

  // Alpha Vantage can return a quota notice in a successful HTTP response.
  const notice = payload['Note'] ?? payload['Information'];
  if (typeof notice === 'string') {
    const limited = /rate limit|call frequency|requests per (day|minute)/i.test(notice);
    throw new MarketDataError(limited ? 'RATE_LIMITED' : 'PROVIDER_ERROR');
  }
  if ('Error Message' in payload) {
    throw new MarketDataError('PROVIDER_ERROR');
  }
  if (!Array.isArray(payload.bestMatches)) {
    throw new MarketDataError('INVALID_RESPONSE');
  }

  const matches: StockMatch[] = [];
  for (const match of payload.bestMatches) {
    if (!isRecord(match)) {
      throw new MarketDataError('INVALID_RESPONSE');
    }
    const region = readField(match, '4. region');
    const type = readField(match, '3. type');
    if (region !== 'United States' || (type !== 'Equity' && type !== 'ETF')) {
      continue;
    }
    const name = readField(match, '2. name');
    matches.push({
      symbol: readField(match, '1. symbol'),
      name: name === 'null' ? null : name,
      type: type === 'Equity' ? 'STOCK' : 'ETF',
      region,
      currency: readField(match, '8. currency'),
    });
  }
  return matches;
}
