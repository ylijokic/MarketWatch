import { MarketDataError } from '../market-data.error.js';
import { parseJsonObject } from '../market-data.response.js';

export function readField(match: Record<string, unknown>, key: string): string {
  const value = match[key];
  if (typeof value !== 'string' || !value.trim()) {
    throw new MarketDataError('INVALID_RESPONSE');
  }
  return value;
}

// Validates a JSON response and detects provider notices before endpoint-specific parsing.
export function parseAlphaVantageResponse(body: string): Record<string, unknown> {
  const payload = parseJsonObject(body);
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
