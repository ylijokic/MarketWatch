import { MarketDataError } from './market-data.error.js';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Rejects malformed JSON and non-object responses before provider-specific validation.
export function parseJsonObject(body: string): Record<string, unknown> {
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new MarketDataError('INVALID_RESPONSE');
  }

  if (!isRecord(payload)) {
    throw new MarketDataError('INVALID_RESPONSE');
  }

  return payload;
}
