import type { PrismaClient, Stock } from '../generated/prisma/client.js';
import type { DailyBar } from '../market-data/market-data.client.js';
import { upsertDailyBars } from './price-history.queries.js';

const BATCH_SIZE = 500;

// Reads and writes daily prices for a single saved stock.
export class PriceHistoryRepository {
  constructor(private readonly db: PrismaClient) {}

  async findByDateRange(stock: Pick<Stock, 'id' | 'symbol'>, from: Date, to: Date): Promise<DailyBar[]> {
    const rows = await this.db.priceHistory.findMany({
      where: { stockId: stock.id, tradingDate: { gte: from, lte: to } },
      orderBy: { tradingDate: 'asc' },
    });

    return rows.map(row => ({
      symbol: stock.symbol,
      tradingDate: row.tradingDate.toISOString().slice(0, 10),
      open: row.open.toString(),
      high: row.high.toString(),
      low: row.low.toString(),
      close: row.close.toString(),
      volume: row.volume.toString(),
    }));
  }

  async latestTradingDate(stockId: number): Promise<string | null> {
    const latest = await this.db.priceHistory.findFirst({
      where: { stockId },
      orderBy: { tradingDate: 'desc' },
      select: { tradingDate: true },
    });
    return latest ? latest.tradingDate.toISOString().slice(0, 10) : null;
  }

  async saveBars(stock: Pick<Stock, 'id' | 'symbol'>, bars: readonly DailyBar[]): Promise<number> {
    if (!bars.length) {
      return 0;
    }

    const dates = new Set<string>();
    for (const bar of bars) {
      if (bar.symbol !== stock.symbol) {
        throw new RangeError('Every bar must belong to the selected stock.');
      }
      if (dates.has(bar.tradingDate)) {
        throw new RangeError('Only one bar per trading date is allowed.');
      }
      dates.add(bar.tradingDate);
    }

    // Acquire row locks in the same order for overlapping imports.
    const ordered = [...bars].sort((a, b) => a.tradingDate.localeCompare(b.tradingDate));
    return this.db.$transaction(async tx => {
      let changed = 0;
      for (let start = 0; start < ordered.length; start += BATCH_SIZE) {
        const batch = ordered.slice(start, start + BATCH_SIZE);
        changed += await tx.$executeRaw(upsertDailyBars(stock.id, batch));
      }
      return changed;
    });
  }
}
