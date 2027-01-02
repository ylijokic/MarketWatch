import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, jest, test } from '@jest/globals';
import { createDatabase } from '../dist/infrastructure/database.js';
import { PriceHistoryRepository } from '../dist/prices/price-history.repository.js';

const bar = {
  symbol: 'SPY',
  tradingDate: '2026-12-24',
  open: '736.6200',
  high: '740.4700',
  low: '736.2700',
  close: '740.2300',
  volume: '27997541',
};

test('skips empty imports and rejects mixed symbols and duplicate dates before writing', async () => {
  const db = { $transaction: jest.fn() };
  const repository = new PriceHistoryRepository(db);
  const stock = { id: 1, symbol: 'SPY' };

  await expect(repository.saveBars(stock, [])).resolves.toBe(0);
  await expect(repository.saveBars(stock, [{ ...bar, symbol: 'EBAY' }])).rejects.toThrow(RangeError);
  await expect(repository.saveBars(stock, [bar, bar])).rejects.toThrow(RangeError);
  expect(db.$transaction).not.toHaveBeenCalled();
});

const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;

integration('PriceHistoryRepository with PostgreSQL', () => {
  let db;
  let repository;
  let stock;

  beforeAll(async () => {
    db = createDatabase(process.env.TEST_DATABASE_URL);
    repository = new PriceHistoryRepository(db);
    stock = await db.stock.create({
      data: { symbol: `TEST-${randomUUID().toUpperCase()}`, type: 'ETF', currency: 'USD' },
    });
  });

  afterAll(async () => {
    try {
      if (stock) {
        await db.priceHistory.deleteMany({ where: { stockId: stock.id } });
        await db.stock.delete({ where: { id: stock.id } });
      }
    } finally {
      await db.$disconnect();
    }
  });

  test('replaying a range changes nothing and a corrected close updates one row', async () => {
    const first = { ...bar, symbol: stock.symbol };
    const second = { ...first, tradingDate: '2026-12-28', volume: '9007199254740993' };
    const bars = [first, second];

    expect(await repository.saveBars(stock, bars)).toBe(2);
    expect(await repository.saveBars(stock, bars)).toBe(0);
    expect(await repository.saveBars(stock, [first, { ...second, close: '740.12345678' }])).toBe(1);

    const rows = await db.priceHistory.findMany({
      where: { stockId: stock.id },
      orderBy: { tradingDate: 'asc' },
    });
    expect(rows).toHaveLength(2);
    expect(rows[0].tradingDate.toISOString()).toBe('2026-12-24T00:00:00.000Z');
    expect(rows[0].close.toString()).toBe('740.23');
    expect(rows[1].close.toString()).toBe('740.12345678');
    expect(rows[1].volume).toBe(9007199254740993n);
  });

  test('rolls back earlier batches when PostgreSQL rejects a later bar', async () => {
    const bars = Array.from({ length: 501 }, (_, index) => ({
      ...bar,
      symbol: stock.symbol,
      tradingDate: new Date(Date.UTC(2020, 0, index + 1)).toISOString().slice(0, 10),
    }));
    // The last row fails the database volume constraint after the first 500 inserts.
    bars[500].volume = '-1';
    await expect(repository.saveBars(stock, bars)).rejects.toThrow('PriceHistory_volume_nonnegative');
    const count = await db.priceHistory.count({
      where: { stockId: stock.id, tradingDate: { lt: new Date('2022-01-01') } },
    });
    expect(count).toBe(0);
  });
});
