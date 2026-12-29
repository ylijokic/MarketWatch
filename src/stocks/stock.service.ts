import type { Listing } from '../generated/prisma/client.js';
import type { ListingRepository } from '../listings/listing.repository.js';

const SEARCH_LIMIT = 20;

export class InvalidStockSearchError extends Error {}

// Validates stock searches and limits how many listings the API returns.
export class StockService {
  constructor(private readonly listings: Pick<ListingRepository, 'search'>) {}

  async searchStocks(query: string): Promise<Listing[]> {
    const keywords = query.trim();
    if (!keywords) {
      throw new InvalidStockSearchError('Search query cannot be blank.');
    }
    if (keywords.includes('\0')) {
      throw new InvalidStockSearchError('Search query cannot contain a null character.');
    }
    return this.listings.search(keywords, SEARCH_LIMIT);
  }
}
