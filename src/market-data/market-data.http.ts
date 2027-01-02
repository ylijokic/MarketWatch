import { MarketDataError } from './market-data.error.js';

const REQUEST_TIMEOUT_MS = 5_000;

// Reads the entire response under one deadline and keeps provider credentials out of errors.
export async function requestMarketData(
  url: URL,
  request: typeof fetch,
  headers: HeadersInit = {},
): Promise<string> {
  const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  try {
    const response = await request(url, { signal, headers, redirect: 'error' });
    if (response.status === 429) {
      throw new MarketDataError('RATE_LIMITED');
    }
    if (!response.ok) {
      throw new MarketDataError(response.status >= 500 ? 'UNAVAILABLE' : 'PROVIDER_ERROR');
    }
    return await response.text();
  } catch (error) {
    if (error instanceof MarketDataError) {
      throw error;
    }
    if (signal.aborted) {
      throw new MarketDataError('TIMEOUT');
    }
    throw new MarketDataError('UNAVAILABLE');
  }
}
