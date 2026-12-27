import { requestAlphaVantage } from './alpha-vantage.http.js';
import { parseSearchResponse } from './alpha-vantage.search.js';
import type { MarketDataClient, StockMatch } from '../market-data.client.js';

// Implements the shared market data contract using Alpha Vantage.
export class AlphaVantageClient implements MarketDataClient {
  constructor(
    private readonly apiKey: string,
    private readonly request: typeof fetch = fetch,
  ) {
    if (!apiKey.trim()) {
      throw new Error('ALPHA_VANTAGE_API_KEY is required');
    }
  }

  // Validates a ticker or company name and requests matching stocks and ETFs.
  async searchStocks(query: string): Promise<StockMatch[]> {
    const keywords = query.trim();
    if (!keywords) {
      throw new RangeError('Search keywords cannot be empty');
    }

    const body = await requestAlphaVantage(
      this.apiKey,
      { function: 'SYMBOL_SEARCH', keywords },
      this.request,
    );
    return parseSearchResponse(body);
  }
}
