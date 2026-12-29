import { GraphQLError } from 'graphql';
import type { Listing, Stock } from '../generated/prisma/client.js';
import { InvalidStockInputError, type StockService } from '../stocks/stock.service.js';

export interface GraphQLContext {
  stockService: StockService;
}

// Expose validation errors while keeping database details out of GraphQL responses.
async function resolveStockQuery<T>(query: Promise<T>, failureMessage: string): Promise<T> {
  try {
    return await query;
  } catch (error) {
    if (error instanceof InvalidStockInputError) {
      throw new GraphQLError(error.message, { extensions: { code: 'BAD_USER_INPUT' } });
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
    ): Promise<Listing[]> => resolveStockQuery(
      stockService.searchStocks(query),
      'Stock search is unavailable.',
    ),
    stock: (
      _parent: unknown,
      { symbol }: { symbol: string },
      { stockService }: GraphQLContext,
    ): Promise<Stock | null> => resolveStockQuery(
      stockService.getStock(symbol),
      'Stock lookup is unavailable.',
    ),
  },
};
