import { requestMarketData } from '../market-data.http.js';

// Builds the Alpha Vantage query with its API key in the URL.
export async function requestAlphaVantage(
  apiKey: string,
  parameters: Record<string, string>,
  request: typeof fetch,
): Promise<string> {
  const url = new URL('https://www.alphavantage.co/query');
  url.search = new URLSearchParams({ ...parameters, apikey: apiKey }).toString();

  return requestMarketData(url, request);
}
