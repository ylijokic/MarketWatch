import type { Listing, Stock } from '../generated/prisma/client.js';
import type { ListingRepository } from '../listings/listing.repository.js';
import type { StockRepository } from './stock.repository.js';

const SEARCH_LIMIT = 20;

export class InvalidStockInputError extends Error {}
export class StockNotFoundError extends Error {}

function normalizeTicker(symbol: string): string {
  const ticker = symbol.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9./-]*$/.test(ticker)) {
    throw new InvalidStockInputError('Enter a valid stock or ETF ticker.');
  }
  return ticker.toUpperCase();
}

// Searches the active directory and manages saved stocks by ticker.
export class StockService {
  constructor(
    private readonly listings: Pick<ListingRepository, 'search' | 'findBySymbol'>,
    private readonly stocks: Pick<StockRepository, 'findBySymbol' | 'save'>,
  ) {}

  async searchStocks(query: string): Promise<Listing[]> {
    const keywords = query.trim();
    if (!keywords) {
      throw new InvalidStockInputError('Search query cannot be blank.');
    }
    if (keywords.includes('\0')) {
      throw new InvalidStockInputError('Search query cannot contain a null character.');
    }
    return this.listings.search(keywords, SEARCH_LIMIT);
  }

  async getStock(symbol: string): Promise<Stock | null> {
    return this.stocks.findBySymbol(normalizeTicker(symbol));
  }

  // Reuse saved stocks even if the ticker has since left the active directory.
  async saveStock(symbol: string): Promise<Stock> {
    const ticker = normalizeTicker(symbol);
    const existing = await this.stocks.findBySymbol(ticker);
    if (existing) {
      return existing;
    }

    const listing = await this.listings.findBySymbol(ticker);
    if (!listing) {
      throw new StockNotFoundError('No active US stock or ETF matches this ticker.');
    }
    return this.stocks.save({ ...listing, region: 'United States' });
  }
}
