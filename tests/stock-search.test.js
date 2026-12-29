import { randomUUID } from 'node:crypto';
import { afterAll, expect, jest, test } from '@jest/globals';
import { createServer } from '../dist/graphql/server.js';
import { createDatabase } from '../dist/infrastructure/database.js';
import { ListingRepository } from '../dist/listings/listing.repository.js';
import { StockRepository } from '../dist/stocks/stock.repository.js';
import { StockService } from '../dist/stocks/stock.service.js';

const server = createServer();
const query = `
  query FindStocks($query: String!) {
    searchStocks(query: $query) { symbol name type exchange currency }
  }
`;

afterAll(async () => {
  await server.stop();
});

async function searchStocks(stockService, keywords) {
  const { body } = await server.executeOperation(
    { query, variables: { query: keywords } },
    { contextValue: { stockService } },
  );
  expect(body.kind).toBe('single');
  return body.singleResult;
}

test('trims the query, requests at most 20 results and returns an empty list for no matches', async () => {
  const search = jest.fn().mockResolvedValue([]);
  const result = await searchStocks(new StockService({ search }, { findBySymbol: jest.fn() }), '  Apple  ');
  expect(search).toHaveBeenCalledWith('Apple', 20);
  expect(result.data).toEqual({ searchStocks: [] });
});

test.each(['   ', 'SP\0Y'])('rejects invalid search input before querying the directory', async (input) => {
  const search = jest.fn();
  const result = await searchStocks(new StockService({ search }, { findBySymbol: jest.fn() }), input);
  expect(result.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  expect(search).not.toHaveBeenCalled();
});

test('reports a database failure without exposing its details', async () => {
  const search = jest.fn().mockRejectedValue(new Error('Internal database details'));
  const result = await searchStocks(new StockService({ search }, { findBySymbol: jest.fn() }), 'SPY');
  expect(result.errors[0].message).toBe('Stock search is unavailable.');
  expect(result.errors[0].extensions.code).toBe('INTERNAL_SERVER_ERROR');
});

const integration = process.env.TEST_DATABASE_URL ? test : test.skip;

integration('ranks exact symbols, prefixes and name matches in PostgreSQL and caps results', async () => {
  const db = createDatabase(process.env.TEST_DATABASE_URL);
  const service = new StockService(new ListingRepository(db), new StockRepository(db));
  const ticker = `TEST-${randomUUID().toUpperCase()}`;
  const listing = { exchange: 'NYSE', currency: 'USD', type: 'STOCK', name: null };
  const exactTicker = { ...listing, symbol: ticker, type: 'ETF' };
  const prefixA = { ...listing, symbol: `${ticker}A`, name: `Fund ${ticker}` };
  const prefixB = { ...listing, symbol: `${ticker}B` };
  const exactName = { ...listing, symbol: `A-${ticker}`, name: ticker };
  const partialName = { ...listing, symbol: `B-${ticker}`, name: `Fund ${ticker.toLowerCase()}` };
  const rows = [exactName, prefixB, exactTicker, prefixA, partialName];
  try {
    await db.listing.createMany({ data: rows });
    const result = await searchStocks(service, `  ${ticker.toLowerCase()}  `);
    expect(result.errors).toBeUndefined();
    expect(result.data.searchStocks).toEqual([exactTicker, prefixA, prefixB, exactName, partialName]);
    expect((await searchStocks(service, `${ticker}%`)).data.searchStocks).toEqual([]);

    const extra = Array.from({ length: 20 }, (_, i) => ({ ...listing, symbol: `${ticker}-${i}` }));
    rows.push(...extra);
    await db.listing.createMany({ data: extra });
    expect((await searchStocks(service, ticker)).data.searchStocks).toHaveLength(20);
  } finally {
    try {
      await db.listing.deleteMany({ where: { symbol: { in: rows.map(row => row.symbol) } } });
    } finally {
      await db.$disconnect();
    }
  }
});
