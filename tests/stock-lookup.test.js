import { randomUUID } from 'node:crypto';
import { afterAll, expect, jest, test } from '@jest/globals';
import { createServer } from '../dist/graphql/server.js';
import { createDatabase } from '../dist/infrastructure/database.js';
import { ListingRepository } from '../dist/listings/listing.repository.js';
import { StockRepository } from '../dist/stocks/stock.repository.js';
import { StockService } from '../dist/stocks/stock.service.js';

const server = createServer();
const query = `
  query StockDetails($symbol: String!) {
    stock(symbol: $symbol) { id symbol name type currency }
  }
`;

afterAll(async () => {
  await server.stop();
});

async function lookup(stockService, symbol) {
  const { body } = await server.executeOperation(
    { query, variables: { symbol } },
    { contextValue: { stockService } },
  );
  expect(body.kind).toBe('single');
  return body.singleResult;
}

test('returns null without searching the directory when a stock is not saved', async () => {
  const search = jest.fn();
  const findBySymbol = jest.fn().mockResolvedValue(null);
  const result = await lookup(new StockService({ search }, { findBySymbol }), 'SPY');
  expect(result.data).toEqual({ stock: null });
  expect(result.errors).toBeUndefined();
  expect(search).not.toHaveBeenCalled();
});

test.each(['  ', 'SP Y', 'SP\0Y'])('rejects invalid tickers before querying PostgreSQL', async (symbol) => {
  const findBySymbol = jest.fn();
  const result = await lookup(new StockService({ search: jest.fn() }, { findBySymbol }), symbol);
  expect(result.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  expect(findBySymbol).not.toHaveBeenCalled();
});

test('distinguishes a database failure from an unsaved stock', async () => {
  const findBySymbol = jest.fn().mockRejectedValue(new Error('Internal database details'));
  const result = await lookup(new StockService({ search: jest.fn() }, { findBySymbol }), 'BRK.B');
  expect(result.data).toEqual({ stock: null });
  expect(result.errors[0].message).toBe('Stock lookup is unavailable.');
  expect(result.errors[0].extensions.code).toBe('INTERNAL_SERVER_ERROR');
});

const integration = process.env.TEST_DATABASE_URL ? test : test.skip;

integration('only returns the ticker after it is saved, preserving a nullable name', async () => {
  const db = createDatabase(process.env.TEST_DATABASE_URL);
  const stocks = new StockRepository(db);
  const service = new StockService(new ListingRepository(db), stocks);
  const symbol = `TEST-${randomUUID().toUpperCase()}.B`;
  const listing = { symbol, name: null, type: 'ETF', currency: 'USD', exchange: 'NYSE' };
  try {
    await db.listing.create({ data: listing });
    expect(await service.searchStocks(symbol)).toEqual([listing]);
    const before = await lookup(service, symbol);
    expect(before.errors).toBeUndefined();
    expect(before.data).toEqual({ stock: null });

    const saved = await stocks.save({ ...listing, region: 'United States' });
    const after = await lookup(service, `  ${symbol.toLowerCase()}  `);
    expect(after.errors).toBeUndefined();
    expect(after.data.stock).toEqual({ ...saved, id: String(saved.id) });
  } finally {
    try {
      await db.stock.deleteMany({ where: { symbol } });
      await db.listing.deleteMany({ where: { symbol } });
    } finally {
      await db.$disconnect();
    }
  }
});
