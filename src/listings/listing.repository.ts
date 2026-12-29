import type { PrismaClient } from '../generated/prisma/client.js';
import type { Listing } from '../market-data/market-data.client.js';

const BATCH_SIZE = 1_000;

// Replaces the directory atomically so readers see a complete set of listings.
export class ListingRepository {
  constructor(private readonly db: PrismaClient) {}

  async replaceAll(listings: Listing[]): Promise<void> {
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
