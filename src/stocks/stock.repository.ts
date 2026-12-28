import type { PrismaClient, Stock } from '../generated/prisma/client.js';
import type { StockMatch } from '../market-data/market-data.client.js';

function normalizeSymbol(symbol: string): string {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized) {
    throw new RangeError('Stock symbol cannot be empty');
  }
  return normalized;
}

// Stores and retrieves US stocks and ETFs by their normalized ticker.
export class StockRepository {
  constructor(private readonly db: PrismaClient) {}

  async findBySymbol(symbol: string): Promise<Stock | null> {
    return this.db.stock.findUnique({ where: { symbol: normalizeSymbol(symbol) } });
  }

  async save(match: StockMatch): Promise<Stock> {
    if (match.region !== 'United States') {
      throw new RangeError('Only US stocks and ETFs are supported');
    }

    const symbol = normalizeSymbol(match.symbol);
    const { name, type, currency } = match;
    return this.db.stock.upsert({
      where: { symbol },
      create: { symbol, name, type, currency },
      // A missing provider name should not erase a previously known name.
      update: { type, currency, ...(name === null ? {} : { name }) },
    });
  }
}
