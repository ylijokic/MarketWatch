export interface StockMatch {
  symbol: string;
  name: string | null;
  type: 'STOCK' | 'ETF';
  region: string;
  currency: string;
}

export interface StockQuote {
  symbol: string;
  tradingDate: string;
  price: string;
  open: string;
  high: string;
  low: string;
  close: string;
  volume: string;
}

// Defines the operations each market data provider must support.
export interface MarketDataClient {
  searchStocks(query: string): Promise<StockMatch[]>;
  getQuote(symbol: string): Promise<StockQuote | null>;
}
