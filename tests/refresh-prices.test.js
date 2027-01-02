import { randomUUID } from 'node:crypto';
import { afterAll, expect, jest, test } from '@jest/globals';
import { createServer } from '../dist/graphql/server.js';
import { createDatabase } from '../dist/infrastructure/database.js';
import { AlpacaClient } from '../dist/market-data/alpaca/alpaca.client.js';
import { PriceHistoryRepository } from '../dist/prices/price-history.repository.js';
import { PriceService } from '../dist/prices/price.service.js';
import { StockRepository } from '../dist/stocks/stock.repository.js';
import { StockService } from '../dist/stocks/stock.service.js';

const server = createServer();
const query = `
  mutation RefreshPrices($symbol: String!) {
    refreshPrices(symbol: $symbol) { symbol from to barsFetched rowsChanged }
  }
`;
const now = () => new Date('2026-12-26T12:00:00Z');
const calendar = [{ date: '2026-12-24', close: '13:00' }];

afterAll(async () => {
  await server.stop();
});

async function refresh(priceService, symbol) {
  const { body } = await server.executeOperation(
    { query, variables: { symbol } },
    { contextValue: { priceService } },
  );
  expect(body.kind).toBe('single');
  return body.singleResult;
}

test.each([['SP Y', 'BAD_USER_INPUT'], ['SPY', 'STOCK_NOT_FOUND']])(
  'rejects %s before contacting the provider', async (symbol, code) => {
    const stocks = new StockService({}, { findBySymbol: jest.fn().mockResolvedValue(null) });
    const request = jest.fn();
    const provider = new AlpacaClient('test-key', 'test-secret', request);
    const result = await refresh(new PriceService(stocks, {}, provider, now), symbol);
    expect(result.errors[0].extensions.code).toBe(code);
    expect(request).not.toHaveBeenCalled();
  },
);

test('returns a configuration error when Alpaca credentials are missing', async () => {
  const result = await refresh(new PriceService({}, {}, null), 'SPY');
  expect(result.errors[0].extensions.code).toBe('MARKET_DATA_UNAVAILABLE');
});

test.each([
  ['invalid calendar', Response.json([{ date: '2026-12-24', close: 'invalid' }]), 'MARKET_DATA_UNAVAILABLE'],
  ['rate limit', new Response(null, { status: 429 }), 'RATE_LIMITED'],
])('does not save partial data after a provider %s', async (_, response, code) => {
  const stocks = { getStock: async () => ({ id: 1, symbol: 'SPY' }) };
  const history = { latestTradingDate: async () => null, saveBars: jest.fn() };
  const request = jest.fn().mockResolvedValueOnce(response);
  const provider = new AlpacaClient('test-key', 'test-secret', request);
  const result = await refresh(new PriceService(stocks, history, provider, now), 'SPY');
  expect(result.errors[0].extensions.code).toBe(code);
  expect(history.saveBars).not.toHaveBeenCalled();
});

const integration = process.env.TEST_DATABASE_URL ? test : test.skip;

integration('imports a year, then rechecks the last session for corrections', async () => {
  const db = createDatabase(process.env.TEST_DATABASE_URL);
  const symbol = `TEST-${randomUUID().toUpperCase()}`;
  const stocks = new StockService({}, new StockRepository(db));
  const history = new PriceHistoryRepository(db);
  const bar = { t: '2026-12-24T05:00:00Z', o: 100, h: 102, l: 99, c: 101, v: 5000 };
  const request = jest.fn(async url => {
    if (url.pathname === '/v2/calendar') return Response.json(calendar);
    return Response.json({ bars: { [symbol]: [bar] }, next_page_token: null });
  });
  const provider = new AlpacaClient('test-key', 'test-secret', request);
  const service = new PriceService(stocks, history, provider, now);
  const stock = await db.stock.create({ data: { symbol, type: 'ETF', currency: 'USD' } });
  try {
    const first = await refresh(service, ` ${symbol.toLowerCase()} `);
    expect(first.errors).toBeUndefined();
    expect(first.data.refreshPrices).toEqual({
      symbol, from: '2025-12-25', to: '2026-12-24', barsFetched: 1, rowsChanged: 1,
    });
    const repeat = await refresh(service, symbol);
    expect(repeat.data.refreshPrices).toEqual({
      symbol, from: '2026-12-24', to: '2026-12-24', barsFetched: 1, rowsChanged: 0,
    });
    bar.c = 101.5;
    const corrected = await refresh(service, symbol);
    expect(corrected.data.refreshPrices.rowsChanged).toBe(1);
    const rows = await db.priceHistory.findMany({ where: { stockId: stock.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0].close.toString()).toBe('101.5');
  } finally {
    try {
      await db.priceHistory.deleteMany({ where: { stockId: stock.id } });
      await db.stock.delete({ where: { id: stock.id } });
    } finally {
      await db.$disconnect();
    }
  }
});
