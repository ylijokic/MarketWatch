import { parseCalendarDate } from '../market-data/calendar-date.js';
import type { DailyBar, DailyPriceClient, TradingCalendar } from '../market-data/market-data.client.js';
import { MarketDataError } from '../market-data/market-data.error.js';
import { StockNotFoundError, type StockService } from '../stocks/stock.service.js';
import type { PriceHistoryRepository } from './price-history.repository.js';

export interface PriceRefresh {
  symbol: string;
  from: string;
  to: string;
  barsFetched: number;
  rowsChanged: number;
}

export class InvalidPriceRangeError extends Error {}

function firstDayOfYearWindow(end: string): string {
  const start = new Date(`${end}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() + 1);
  start.setUTCFullYear(start.getUTCFullYear() - 1);
  return start.toISOString().slice(0, 10);
}

// Reads stored history and coordinates price refreshes for saved stocks.
export class PriceService {
  constructor(
    private readonly stocks: Pick<StockService, 'getStock'>,
    private readonly history: Pick<PriceHistoryRepository, 'findByDateRange' | 'latestTradingDate' | 'saveBars'>,
    private readonly provider: (DailyPriceClient & TradingCalendar) | null,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async getPriceHistory(symbol: string, from: string, to: string): Promise<DailyBar[]> {
    const start = parseCalendarDate(from);
    const end = parseCalendarDate(to);
    if (!start || !end || start > end) {
      throw new InvalidPriceRangeError('Provide valid YYYY-MM-DD dates with from on or before to.');
    }
    const stock = await this.stocks.getStock(symbol);
    if (!stock) {
      throw new StockNotFoundError('Save the stock before requesting its price history.');
    }
    return this.history.findByDateRange(stock, start, end);
  }

  async refreshPrices(symbol: string): Promise<PriceRefresh> {
    if (!this.provider) {
      throw new MarketDataError('UNAVAILABLE');
    }
    const stock = await this.stocks.getStock(symbol);
    if (!stock) {
      throw new StockNotFoundError('Save the stock before refreshing its prices.');
    }

    const latest = await this.history.latestTradingDate(stock.id);
    const to = await this.provider.latestCompletedTradingDate(this.clock());
    const from = latest ?? firstDayOfYearWindow(to);
    if (from > to) {
      throw new MarketDataError('INVALID_RESPONSE');
    }

    const bars = await this.provider.getDailyBars([stock.symbol], from, to);
    const rowsChanged = await this.history.saveBars(stock, bars);
    return { symbol: stock.symbol, from, to, barsFetched: bars.length, rowsChanged };
  }
}
