import { expect, jest, test } from '@jest/globals';
import { AlpacaClient } from '../dist/market-data/alpaca/alpaca.client.js';

const winter = { t: '2026-01-02T05:00:00Z', o: 100, h: 102, l: 99, c: 101.125, v: 5000 };
const summer = { ...winter, t: '2026-07-01T04:00:00Z' };

function page(bars, token = null) {
  return Response.json({ bars, next_page_token: token });
}

function getBars(request) {
  const client = new AlpacaClient('test-key', 'test-secret', request);
  return client.getDailyBars(['SPY', 'EBAY'], '2026-01-01', '2026-12-31');
}

test('requests raw SIP bars once per page and retains every symbol across pages', async () => {
  const request = jest.fn()
    .mockResolvedValueOnce(page({ EBAY: [winter] }, 'first+token'))
    .mockResolvedValueOnce(page({ EBAY: [summer], SPY: [winter] }, 'second'))
    .mockResolvedValueOnce(page({ SPY: [summer] }));
  const client = new AlpacaClient('test-key', 'test-secret', request);
  const bars = await client.getDailyBars([' spy ', 'EBAY', 'SPY'], '2026-01-01', '2026-12-31');

  expect(bars[0]).toEqual({
    symbol: 'EBAY', tradingDate: '2026-01-02', open: '100', high: '102',
    low: '99', close: '101.125', volume: '5000',
  });
  expect(bars.map(bar => [bar.symbol, bar.tradingDate])).toEqual([
    ['EBAY', '2026-01-02'], ['EBAY', '2026-07-01'], ['SPY', '2026-01-02'], ['SPY', '2026-07-01'],
  ]);
  expect(request).toHaveBeenCalledTimes(3);
  const [url, options] = request.mock.calls[0];
  expect(url.origin + url.pathname).toBe('https://data.alpaca.markets/v2/stocks/bars');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    symbols: 'SPY,EBAY', timeframe: '1Day', feed: 'sip', adjustment: 'raw',
    start: '2026-01-01', end: '2026-12-31T23:59:59Z', limit: '10000',
  });
  expect(options.headers).toEqual({
    'APCA-API-KEY-ID': 'test-key', 'APCA-API-SECRET-KEY': 'test-secret',
  });
  expect(request.mock.calls.map(([url]) => url.searchParams.get('page_token')))
    .toEqual([null, 'first+token', 'second']);
});

test('uses the New York date when the UTC calendar date differs', async () => {
  const bar = { ...winter, t: '2026-07-02T01:00:00Z' };
  await expect(getBars(async () => page({ SPY: [bar] })))
    .resolves.toMatchObject([{ tradingDate: '2026-07-01' }]);
});

test('returns an empty array for a successful response with no bars', async () => {
  await expect(getBars(async () => page({}))).resolves.toEqual([]);
});

test.each([
  ['2026-12-24T18:14:59Z', '2026-12-23'],
  ['2026-12-24T18:15:00Z', '2026-12-24'],
  ['2026-12-26T19:00:00Z', '2026-12-24'],
  ['2026-12-28T21:14:59Z', '2026-12-24'],
  ['2026-12-28T21:15:00Z', '2026-12-28'],
  ['2026-07-01T20:15:00Z', '2026-07-01'],
])('selects the latest eligible session at %s', async (now, expected) => {
  const sessions = [
    { date: '2026-12-23', close: '16:00' },
    { date: '2026-12-24', close: '13:00' },
    { date: '2026-12-28', close: '16:00' },
    { date: '2026-07-01', close: '16:00' },
  ];
  const request = jest.fn().mockResolvedValue(Response.json(sessions));
  const client = new AlpacaClient('test-key', 'test-secret', request);
  expect(await client.latestCompletedTradingDate(new Date(now))).toBe(expected);
  const [url] = request.mock.calls[0];
  expect(url.origin + url.pathname).toBe('https://paper-api.alpaca.markets/v2/calendar');
  expect(url.searchParams.get('end')).toBe(now.slice(0, 10));
});

test('caps a same-day bars request at the free SIP cutoff', async () => {
  jest.useFakeTimers({ now: new Date('2026-12-24T18:15:00Z') });
  try {
    const request = jest.fn().mockResolvedValue(page({}));
    const client = new AlpacaClient('test-key', 'test-secret', request);
    await client.getDailyBars(['SPY'], '2026-12-24', '2026-12-24');
    expect(request.mock.calls[0][0].searchParams.get('end')).toBe('2026-12-24T18:00:00.000Z');
  } finally {
    jest.useRealTimers();
  }
});

test.each([
  [[], '2026-01-01', '2026-12-31'],
  [['SPY,EBAY'], '2026-01-01', '2026-12-31'],
  [['SPY'], '2026-02-29', '2026-12-31'],
  [['SPY'], '2026-12-31', '2026-01-01'],
])('rejects invalid symbols or dates before sending a request', async (symbols, from, to) => {
  const request = jest.fn();
  const client = new AlpacaClient('test-key', 'test-secret', request);
  await expect(client.getDailyBars(symbols, from, to)).rejects.toThrow(RangeError);
  expect(request).not.toHaveBeenCalled();
});

test.each([
  ['invalid JSON', new Response('invalid')],
  ['missing bars', Response.json({ next_page_token: null })],
  ['missing page token', Response.json({ bars: {} })],
  ['unexpected ticker', page({ IBM: [winter] })],
  ['invalid timestamp', page({ SPY: [{ ...winter, t: 'invalid' }] })],
  ['out-of-range date', page({ SPY: [{ ...winter, t: '2025-12-31T05:00:00Z' }] })],
  ['missing close', page({ SPY: [{ ...winter, c: undefined }] })],
  ['inconsistent prices', page({ SPY: [{ ...winter, h: 100 }] })],
  ['fractional volume', page({ SPY: [{ ...winter, v: 1.5 }] })],
])('rejects %s', async (_, response) => {
  await expect(getBars(async () => response)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
});

test('rejects the entire request when a later page is rate limited', async () => {
  const request = jest.fn()
    .mockResolvedValueOnce(page({ EBAY: [winter] }, 'next'))
    .mockResolvedValueOnce(new Response(null, { status: 429 }));
  await expect(getBars(request)).rejects.toMatchObject({ code: 'RATE_LIMITED' });
  expect(request).toHaveBeenCalledTimes(2);
});

test.each([
  ['repeated token', page({ SPY: [summer] }, 'next')],
  ['duplicate trading date', page({ EBAY: [winter] })],
])('stops pagination on a %s', async (_, secondPage) => {
  const request = jest.fn()
    .mockResolvedValueOnce(page({ EBAY: [winter] }, 'next'))
    .mockResolvedValueOnce(secondPage);
  await expect(getBars(request)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  expect(request).toHaveBeenCalledTimes(2);
});
