export interface StockMatch {
  symbol: string;
  name: string | null;
  type: 'STOCK' | 'ETF';
  region: string;
  currency: string;
}

// Defines the operations each market data provider must support.
export interface MarketDataClient {
  searchStocks(query: string): Promise<StockMatch[]>;
}
