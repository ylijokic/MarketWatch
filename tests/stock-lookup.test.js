import { randomUUID } from 'node:crypto';
import { afterAll, expect, jest, test } from '@jest/globals';
import { createServer } from '../dist/graphql/server.js';
import { createDatabase } from '../dist/infrastructure/database.js';
import { ListingRepository } from '../dist/listings/listing.repository.js';
import { StockRepository } from '../dist/stocks/stock.repository.js';
import { StockService } from '../dist/stocks/stock.service.js';

const server = createServer();
const lookupQuery = `
  query StockDetails($symbol: String!) {
    stock(symbol: $symbol) { id symbol name type currency }
  }
`;
const saveMutation = `
  mutation SaveStock($symbol: String!) {
    saveStock(symbol: $symbol) { id symbol name type currency }
  }
`;

afterAll(async () => {
  await server.stop();
});

async function execute(stockService, query, symbol) {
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
  const result = await execute(new StockService({ search }, { findBySymbol }), lookupQuery, 'SPY');
  expect(result.data).toEqual({ stock: null });
  expect(result.errors).toBeUndefined();
  expect(search).not.toHaveBeenCalled();
});

test.each(['  ', 'SP Y', 'SP\0Y'])('rejects invalid tickers before querying PostgreSQL', async (symbol) => {
  const findBySymbol = jest.fn();
  const result = await execute(new StockService({ search: jest.fn() }, { findBySymbol }), lookupQuery, symbol);
  expect(result.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  expect(findBySymbol).not.toHaveBeenCalled();
});

test('distinguishes a database failure from an unsaved stock', async () => {
  const findBySymbol = jest.fn().mockRejectedValue(new Error('Internal database details'));
  const result = await execute(new StockService({ search: jest.fn() }, { findBySymbol }), lookupQuery, 'BRK.B');
  expect(result.data).toEqual({ stock: null });
  expect(result.errors[0].message).toBe('Stock lookup is unavailable.');
  expect(result.errors[0].extensions.code).toBe('INTERNAL_SERVER_ERROR');
});

test('returns the existing stock without looking up the directory or writing again', async () => {
  const saved = { id: 7, symbol: 'SPY', name: 'SPDR S&P 500 ETF Trust', type: 'ETF', currency: 'USD' };
  const listings = { findBySymbol: jest.fn() };
  const stocks = { findBySymbol: jest.fn().mockResolvedValue(saved), save: jest.fn() };
  const result = await execute(new StockService(listings, stocks), saveMutation, '  spy  ');

  expect(result.data.saveStock).toEqual({ ...saved, id: '7' });
  expect(stocks.findBySymbol).toHaveBeenCalledWith('SPY');
  expect(listings.findBySymbol).not.toHaveBeenCalled();
  expect(stocks.save).not.toHaveBeenCalled();
});

test('returns STOCK_NOT_FOUND for a valid ticker without an exact match', async () => {
  const listings = { findBySymbol: jest.fn().mockResolvedValue(null) };
  const stocks = { findBySymbol: jest.fn().mockResolvedValue(null), save: jest.fn() };
  const result = await execute(new StockService(listings, stocks), saveMutation, '  sp  ');

  expect(result.data).toBeNull();
  expect(result.errors[0].extensions.code).toBe('STOCK_NOT_FOUND');
  expect(listings.findBySymbol).toHaveBeenCalledWith('SP');
  expect(stocks.save).not.toHaveBeenCalled();
});

test('rejects malformed tickers before saving or querying either table', async () => {
  const listings = { findBySymbol: jest.fn() };
  const stocks = { findBySymbol: jest.fn(), save: jest.fn() };
  const result = await execute(new StockService(listings, stocks), saveMutation, 'SP Y');

  expect(result.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  expect(stocks.findBySymbol).not.toHaveBeenCalled();
  expect(listings.findBySymbol).not.toHaveBeenCalled();
  expect(stocks.save).not.toHaveBeenCalled();
});

const integration = process.env.TEST_DATABASE_URL ? test : test.skip;

integration('search, save twice and look up the same stock, preserving a nullable name', async () => {
  const db = createDatabase(process.env.TEST_DATABASE_URL);
  const stocks = new StockRepository(db);
  const service = new StockService(new ListingRepository(db), stocks);
  const symbol = `TEST-${randomUUID().toUpperCase()}.B`;
  const listing = { symbol, name: null, type: 'ETF', currency: 'USD', exchange: 'NYSE' };
  try {
    await db.listing.create({ data: listing });
    expect(await service.searchStocks(symbol)).toEqual([listing]);
    const before = await execute(service, lookupQuery, symbol);
    expect(before.errors).toBeUndefined();
    expect(before.data).toEqual({ stock: null });

    const prefix = await execute(service, saveMutation, symbol.slice(0, -2));
    expect(prefix.errors[0].extensions.code).toBe('STOCK_NOT_FOUND');

    const first = await execute(service, saveMutation, `  ${symbol.toLowerCase()}  `);
    expect(first.errors).toBeUndefined();
    expect(first.data.saveStock).toEqual({
      id: expect.any(String), symbol, name: null, type: 'ETF', currency: 'USD',
    });
    const repeat = await execute(service, saveMutation, symbol);
    expect(repeat.data.saveStock).toEqual(first.data.saveStock);
    const after = await execute(service, lookupQuery, symbol);
    expect(after.errors).toBeUndefined();
    expect(after.data.stock).toEqual(first.data.saveStock);
  } finally {
    try {
      await db.stock.deleteMany({ where: { symbol } });
      await db.listing.deleteMany({ where: { symbol } });
    } finally {
      await db.$disconnect();
    }
  }
});
