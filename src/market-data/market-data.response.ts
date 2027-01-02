import { MarketDataError } from './market-data.error.js';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Rejects malformed JSON before provider-specific validation.
export function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    throw new MarketDataError('INVALID_RESPONSE');
  }
}

export function parseJsonObject(body: string): Record<string, unknown> {
  const payload = parseJson(body);
  if (!isRecord(payload)) {
    throw new MarketDataError('INVALID_RESPONSE');
  }

  return payload;
}
