import type { Listing, PrismaClient } from '../generated/prisma/client.js';
import type { Listing as ImportedListing } from '../market-data/market-data.client.js';
import { rankedListingSearch } from './listing.queries.js';

const BATCH_SIZE = 1_000;

// Reads the local directory and replaces it atomically during imports.
export class ListingRepository {
  constructor(private readonly db: PrismaClient) {}

  async findBySymbol(symbol: string): Promise<Listing | null> {
    return this.db.listing.findUnique({ where: { symbol } });
  }

  async search(query: string, limit: number): Promise<Listing[]> {
    return this.db.$queryRaw<Listing[]>(rankedListingSearch(query, limit));
  }

  async replaceAll(listings: ImportedListing[]): Promise<void> {
    if (!listings.length) {
      throw new RangeError('Cannot replace the directory with an empty list');
    }

    await this.db.$transaction(async (tx) => {
      await tx.listing.deleteMany();
      for (let start = 0; start < listings.length; start += BATCH_SIZE) {
        await tx.listing.createMany({ data: listings.slice(start, start + BATCH_SIZE) });
      }
    }, { isolationLevel: 'Serializable', timeout: 30_000 });
  }
}
