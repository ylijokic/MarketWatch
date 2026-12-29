import { createDatabase } from '../infrastructure/database.js';
import { AlphaVantageClient } from '../market-data/alpha-vantage/alpha-vantage.client.js';
import { ListingRepository } from './listing.repository.js';

// Fetches and validates the directory before replacing the stored listings.
async function importListings(): Promise<void> {
  const client = new AlphaVantageClient(process.env.ALPHA_VANTAGE_API_KEY ?? '');
  const db = createDatabase(process.env.DATABASE_URL ?? '');
  try {
    const repository = new ListingRepository(db);
    // Check connectivity and the migration before spending an Alpha Vantage request.
    await db.listing.findFirst({ select: { symbol: true } });
    const { listings, skippedSymbols } = await client.getActiveListings();
    await repository.replaceAll(listings);
    console.log(`Imported ${listings.length} active US listings.`);
    if (skippedSymbols.length) {
      console.log(`Skipped unsupported tickers: ${skippedSymbols.join(', ')}`);
    }
  } finally {
    await db.$disconnect();
  }
}

try {
  await importListings();
} catch (error) {
  if (error instanceof Error && 'code' in error && error.code === 'P1001') {
    console.error('Cannot reach PostgreSQL. Check that it is running and DATABASE_URL uses its port.');
  } else if (error instanceof Error && 'code' in error && error.code === 'P2021') {
    console.error('The listing table is missing. Run npx prisma migrate deploy first.');
  } else {
    console.error(error instanceof Error ? error.message : 'Listing import failed.');
  }
  process.exitCode = 1;
}
