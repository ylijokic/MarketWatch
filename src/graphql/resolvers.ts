import { GraphQLError } from 'graphql';
import type { Listing, Stock } from '../generated/prisma/client.js';
import type { DailyBar } from '../market-data/market-data.client.js';
import { MarketDataError } from '../market-data/market-data.error.js';
import { InvalidPriceRangeError, type PriceRefresh, type PriceService } from '../prices/price.service.js';
import { InvalidStockInputError, StockNotFoundError, type StockService } from '../stocks/stock.service.js';

export interface GraphQLContext {
  stockService: StockService;
  priceService: PriceService;
}

// Expose validation errors while keeping database details out of GraphQL responses.
async function resolveStockOperation<T>(operation: Promise<T>, failureMessage: string): Promise<T> {
  try {
    return await operation;
  } catch (error) {
    if (error instanceof InvalidStockInputError || error instanceof InvalidPriceRangeError) {
      throw new GraphQLError(error.message, { extensions: { code: 'BAD_USER_INPUT' } });
    }
    if (error instanceof StockNotFoundError) {
      throw new GraphQLError(error.message, { extensions: { code: 'STOCK_NOT_FOUND' } });
    }
    if (error instanceof MarketDataError) {
      const code = error.code === 'RATE_LIMITED' ? 'RATE_LIMITED' : 'MARKET_DATA_UNAVAILABLE';
      throw new GraphQLError('Market data is unavailable.', { extensions: { code } });
    }
    throw new GraphQLError(failureMessage, { extensions: { code: 'INTERNAL_SERVER_ERROR' } });
  }
}

export const resolvers = {
  Query: {
    health: (): boolean => true,
    searchStocks: (
      _parent: unknown,
      { query }: { query: string },
      { stockService }: GraphQLContext,
    ): Promise<Listing[]> => resolveStockOperation(
      stockService.searchStocks(query),
      'Stock search is unavailable.',
    ),
    stock: (
      _parent: unknown,
      { symbol }: { symbol: string },
      { stockService }: GraphQLContext,
    ): Promise<Stock | null> => resolveStockOperation(
      stockService.getStock(symbol),
      'Stock lookup is unavailable.',
    ),
    priceHistory: (
      _parent: unknown,
      { symbol, from, to }: { symbol: string; from: string; to: string },
      { priceService }: GraphQLContext,
    ): Promise<DailyBar[]> => resolveStockOperation(
      priceService.getPriceHistory(symbol, from, to),
      'Price history is unavailable.',
    ),
  },
  Mutation: {
    refreshPrices: (
      _parent: unknown,
      { symbol }: { symbol: string },
      { priceService }: GraphQLContext,
    ): Promise<PriceRefresh> => resolveStockOperation(
      priceService.refreshPrices(symbol),
      'Unable to refresh prices.',
    ),
    saveStock: (
      _parent: unknown,
      { symbol }: { symbol: string },
      { stockService }: GraphQLContext,
    ): Promise<Stock> => resolveStockOperation(
      stockService.saveStock(symbol),
      'Unable to save stock.',
    ),
  },
};
