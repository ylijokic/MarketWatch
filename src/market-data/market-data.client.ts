export interface Listing {
  symbol: string;
  name: string | null;
  exchange: string;
  type: 'STOCK' | 'ETF';
  currency: 'USD';
}

export interface ListingDirectory {
  listings: Listing[];
  skippedSymbols: string[];
}

export interface StockMatch {
  symbol: string;
  name: string | null;
  type: 'STOCK' | 'ETF';
  region: string;
  currency: string;
}

export interface DailyBar {
  symbol: string;
  tradingDate: string;
  open: string;
  high: string;
  low: string;
  close: string;
  volume: string;
}

export interface StockQuote extends DailyBar {
  price: string;
}

// Retrieves unadjusted daily bars for an inclusive range of completed trading days.
export interface DailyPriceClient {
  getDailyBars(symbols: string[], from: string, to: string): Promise<DailyBar[]>;
}

// Resolves the latest completed US session available on the delayed feed.
export interface TradingCalendar {
  latestCompletedTradingDate(now: Date): Promise<string>;
}

// Defines the search and quote operations supported by the existing client.
export interface MarketDataClient {
  searchStocks(query: string): Promise<StockMatch[]>;
  getQuote(symbol: string): Promise<StockQuote | null>;
}
