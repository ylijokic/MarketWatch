import { startStandaloneServer } from '@apollo/server/standalone';
import { createServer } from './graphql/server.js';
import { createDatabase } from './infrastructure/database.js';
import { ListingRepository } from './listings/listing.repository.js';
import { StockRepository } from './stocks/stock.repository.js';
import { StockService } from './stocks/stock.service.js';

const port = Number(process.env.PORT ?? 4000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

const db = createDatabase(process.env.DATABASE_URL ?? '');
const stockService = new StockService(new ListingRepository(db), new StockRepository(db));
const { url } = await startStandaloneServer(createServer(), {
  listen: { host: '127.0.0.1', port },
  context: async () => ({ stockService }),
});
console.log(`MarketWatch API listening at ${url}`);
