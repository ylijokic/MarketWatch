import { randomUUID } from 'node:crypto';
import { afterAll, expect, jest, test } from '@jest/globals';
import { createServer } from '../dist/graphql/server.js';
import { createDatabase } from '../dist/infrastructure/database.js';
import { PriceHistoryRepository } from '../dist/prices/price-history.repository.js';
import { PriceService } from '../dist/prices/price.service.js';
import { StockRepository } from '../dist/stocks/stock.repository.js';
import { StockService } from '../dist/stocks/stock.service.js';

const server = createServer();
const query = `
  query PriceHistory($symbol: String!, $from: String!, $to: String!) {
    priceHistory(symbol: $symbol, from: $from, to: $to) {
      symbol tradingDate open high low close volume
    }
  }
`;

afterAll(async () => {
  await server.stop();
});

async function readHistory(priceService, symbol, from, to) {
  const { body } = await server.executeOperation(
    { query, variables: { symbol, from, to } },
    { contextValue: { priceService } },
  );
  expect(body.kind).toBe('single');
  return body.singleResult;
}

test.each([
  ['2026-02-29', '2026-03-01'],
  ['2026-02-01', '2026-02-30'],
  ['2026-01-02', '2026-01-01'],
  ['2026-01-01T00:00:00Z', '2026-01-02'],
  ['2026-1-1', '2026-01-02'],
])('rejects invalid or reversed dates %s through %s before a lookup', async (from, to) => {
  const stocks = { getStock: jest.fn() };
  const result = await readHistory(new PriceService(stocks, {}, null), 'SPY', from, to);
  expect(result.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  expect(stocks.getStock).not.toHaveBeenCalled();
});

test.each([['SP Y', 'BAD_USER_INPUT'], ['SPY', 'STOCK_NOT_FOUND']])(
  'reports %s without querying price history', async (symbol, code) => {
    const stocks = new StockService({}, { findBySymbol: jest.fn().mockResolvedValue(null) });
    const history = { findByDateRange: jest.fn() };
    const result = await readHistory(new PriceService(stocks, history, null), symbol, '2024-02-29', '2024-02-29');
    expect(result.errors[0].extensions.code).toBe(code);
    expect(history.findByDateRange).not.toHaveBeenCalled();
  },
);

test('returns an empty list for a saved ticker with no bars and never calls Alpaca', async () => {
  const stock = { id: 1, symbol: 'SPY' };
  const stocks = { getStock: async () => stock };
  const history = { findByDateRange: jest.fn().mockResolvedValue([]) };
  const provider = { getDailyBars: jest.fn(), latestCompletedTradingDate: jest.fn() };
  const result = await readHistory(new PriceService(stocks, history, provider), 'SPY', '2024-02-29', '2024-02-29');
  expect(result.data).toEqual({ priceHistory: [] });
  expect(history.findByDateRange).toHaveBeenCalledWith(stock, new Date('2024-02-29'), new Date('2024-02-29'));
  expect(provider.getDailyBars).not.toHaveBeenCalled();
  expect(provider.latestCompletedTradingDate).not.toHaveBeenCalled();
});

const integration = process.env.TEST_DATABASE_URL ? test : test.skip;

integration('reads only the selected stock and inclusive dates in order without provider credentials', async () => {
  const db = createDatabase(process.env.TEST_DATABASE_URL);
  const history = new PriceHistoryRepository(db);
  const service = new PriceService(new StockService({}, new StockRepository(db)), history, null);
  const symbol = `TEST-${randomUUID().toUpperCase()}`;
  const symbols = [symbol, `${symbol}-B`];
  const bar = {
    symbol, tradingDate: '2026-12-24', open: '736.62', high: '740.47',
    low: '736.27', close: '740.12345678', volume: '9007199254740993',
  };
  const next = { ...bar, tradingDate: '2026-12-28', close: '739.5' };
  try {
    const stock = await db.stock.create({ data: { symbol, type: 'ETF', currency: 'USD' } });
    const other = await db.stock.create({ data: { symbol: symbols[1], type: 'STOCK', currency: 'USD' } });
    await history.saveBars(stock, [
      next, { ...bar, tradingDate: '2026-12-23' }, bar, { ...bar, tradingDate: '2026-12-29' },
    ]);
    await history.saveBars(other, [{ ...bar, symbol: other.symbol }]);

    const result = await readHistory(service, ` ${symbol.toLowerCase()} `, bar.tradingDate, next.tradingDate);
    expect(result.errors).toBeUndefined();
    expect(result.data.priceHistory).toEqual([bar, next]);
    const single = await readHistory(service, symbol, next.tradingDate, next.tradingDate);
    expect(single.data.priceHistory).toEqual([next]);
  } finally {
    try {
      await db.priceHistory.deleteMany({ where: { stock: { symbol: { in: symbols } } } });
      await db.stock.deleteMany({ where: { symbol: { in: symbols } } });
    } finally {
      await db.$disconnect();
    }
  }
});
