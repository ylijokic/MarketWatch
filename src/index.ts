import { startStandaloneServer } from '@apollo/server/standalone';
import { createServer } from './graphql/server.js';
import { createDatabase } from './infrastructure/database.js';
import { ListingRepository } from './listings/listing.repository.js';
import { AlpacaClient } from './market-data/alpaca/alpaca.client.js';
import { PriceHistoryRepository } from './prices/price-history.repository.js';
import { PriceService } from './prices/price.service.js';
import { StockRepository } from './stocks/stock.repository.js';
import { StockService } from './stocks/stock.service.js';

const port = Number(process.env.PORT ?? 4000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

const db = createDatabase(process.env.DATABASE_URL ?? '');
const stockService = new StockService(new ListingRepository(db), new StockRepository(db));
const { ALPACA_API_KEY_ID, ALPACA_API_SECRET_KEY } = process.env;
const priceService = ALPACA_API_KEY_ID?.trim() && ALPACA_API_SECRET_KEY?.trim()
  ? new PriceService(
      stockService,
      new PriceHistoryRepository(db),
      new AlpacaClient(ALPACA_API_KEY_ID, ALPACA_API_SECRET_KEY),
    )
  : null;
const { url } = await startStandaloneServer(createServer(), {
  listen: { host: '127.0.0.1', port },
  context: async () => ({ stockService, priceService }),
});
console.log(`MarketWatch API listening at ${url}`);
