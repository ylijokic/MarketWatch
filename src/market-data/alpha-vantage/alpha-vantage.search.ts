import type { StockMatch } from '../market-data.client.js';
import { MarketDataError } from '../market-data.error.js';
import { isRecord } from '../market-data.response.js';
import { parseAlphaVantageResponse, readField } from './alpha-vantage.response.js';

// Checks for provider errors and maps valid search results to US stocks and ETFs.
export function parseSearchResponse(body: string): StockMatch[] {
  const payload = parseAlphaVantageResponse(body);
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
