import { requestAlphaVantage } from './alpha-vantage.http.js';
import { parseListingResponse } from './alpha-vantage.listings.js';
import { parseQuoteResponse } from './alpha-vantage.quote.js';
import { parseSearchResponse } from './alpha-vantage.search.js';
import type { ListingDirectory, MarketDataClient, StockMatch, StockQuote } from '../market-data.client.js';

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

  // Downloads the active US listing directory in a single request.
  async getActiveListings(): Promise<ListingDirectory> {
    const body = await requestAlphaVantage(
      this.apiKey,
      { function: 'LISTING_STATUS', state: 'active' },
      this.request,
    );
    return parseListingResponse(body);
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

  // Retrieves the latest end-of-day quote for one stock or ETF.
  async getQuote(symbol: string): Promise<StockQuote | null> {
    const ticker = symbol.trim().toUpperCase();
    if (!ticker) {
      throw new RangeError('Stock symbol cannot be empty');
    }

    const body = await requestAlphaVantage(
      this.apiKey,
      { function: 'GLOBAL_QUOTE', symbol: ticker },
      this.request,
    );
    return parseQuoteResponse(body, ticker);
  }
}
