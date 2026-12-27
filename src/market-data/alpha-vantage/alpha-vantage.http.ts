import { MarketDataError } from '../market-data.error.js';

const REQUEST_TIMEOUT_MS = 5_000;

// Fetches the raw response body and translates HTTP failures and timeouts into market data errors.
export async function requestAlphaVantage(
  apiKey: string,
  parameters: Record<string, string>,
  request: typeof fetch,
): Promise<string> {
  const url = new URL('https://www.alphavantage.co/query');
  url.search = new URLSearchParams({ ...parameters, apikey: apiKey }).toString();

  const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  try {
    const response = await request(url, { signal });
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
    // Transport errors can include the request URL, which contains the API key.
    throw new MarketDataError('UNAVAILABLE');
  }
}
