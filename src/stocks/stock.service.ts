import type { Listing, Stock } from '../generated/prisma/client.js';
import type { ListingRepository } from '../listings/listing.repository.js';
import type { StockRepository } from './stock.repository.js';

const SEARCH_LIMIT = 20;

export class InvalidStockInputError extends Error {}

// Searches the active directory and looks up saved stocks by ticker.
export class StockService {
  constructor(
    private readonly listings: Pick<ListingRepository, 'search'>,
    private readonly stocks: Pick<StockRepository, 'findBySymbol'>,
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
    const ticker = symbol.trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9./-]*$/.test(ticker)) {
      throw new InvalidStockInputError('Enter a valid stock or ETF ticker.');
    }
    return this.stocks.findBySymbol(ticker);
  }
}
