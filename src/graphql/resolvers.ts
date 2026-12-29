import { GraphQLError } from 'graphql';
import type { Listing } from '../generated/prisma/client.js';
import { InvalidStockSearchError, type StockService } from '../stocks/stock.service.js';

export interface GraphQLContext {
  stockService: StockService;
}

export const resolvers = {
  Query: {
    health: (): boolean => true,
    searchStocks: async (
      _parent: unknown,
      { query }: { query: string },
      { stockService }: GraphQLContext,
    ): Promise<Listing[]> => {
      try {
        return await stockService.searchStocks(query);
      } catch (error) {
        if (error instanceof InvalidStockSearchError) {
          throw new GraphQLError(error.message, { extensions: { code: 'BAD_USER_INPUT' } });
        }
        throw new GraphQLError('Stock search is unavailable.', {
          extensions: { code: 'INTERNAL_SERVER_ERROR' },
        });
      }
    },
  },
};
