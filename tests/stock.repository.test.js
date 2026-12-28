import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';
import { createDatabase } from '../dist/infrastructure/database.js';
import { StockRepository } from '../dist/stocks/stock.repository.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = databaseUrl ? describe : describe.skip;

integration('StockRepository with PostgreSQL', () => {
  let db;
  let repository;
  const symbol = `TEST-${randomUUID().toUpperCase()}`;
  const match = {
    symbol,
    name: 'Example ETF',
    type: 'ETF',
    region: 'United States',
    currency: 'USD',
  };

  beforeAll(() => {
    db = createDatabase(databaseUrl);
    repository = new StockRepository(db);
  });

  afterAll(async () => {
    try {
      await db.stock.deleteMany({ where: { symbol } });
    } finally {
      await db.$disconnect();
    }
  });

  test('reuses the stock ID across saves and preserves a known name', async () => {
    expect(await repository.findBySymbol(symbol)).toBeNull();
    const first = await repository.save({ ...match, name: null });
    expect(first.name).toBeNull();
    const updated = await repository.save({ ...match, symbol: ` ${symbol.toLowerCase()} ` });
    const repeat = await repository.save({ ...match, name: null });

    expect(updated.id).toBe(first.id);
    expect(repeat).toEqual(updated);
    expect(await repository.findBySymbol(symbol.toLowerCase())).toEqual({
      id: first.id,
      symbol,
      name: 'Example ETF',
      type: 'ETF',
      currency: 'USD',
    });
  });

  test('rejects a non-US listing before writing it', async () => {
    await expect(repository.save({ ...match, region: 'Canada', name: 'Foreign ETF' }))
      .rejects.toThrow(RangeError);
  });
});
