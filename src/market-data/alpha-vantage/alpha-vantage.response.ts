import { MarketDataError } from '../market-data.error.js';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readField(match: Record<string, unknown>, key: string): string {
  const value = match[key];
  if (typeof value !== 'string' || !value.trim()) {
    throw new MarketDataError('INVALID_RESPONSE');
  }
  return value;
}

// Validates a JSON response and detects provider notices before endpoint-specific parsing.
export function parseAlphaVantageResponse(body: string): Record<string, unknown> {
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
  return payload;
}
