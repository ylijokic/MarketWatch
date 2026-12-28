import { afterEach, expect, jest, test } from '@jest/globals';
import { AlphaVantageClient } from '../dist/market-data/alpha-vantage/alpha-vantage.client.js';
import { requestAlphaVantage } from '../dist/market-data/alpha-vantage/alpha-vantage.http.js';
import { parseSearchResponse } from '../dist/market-data/alpha-vantage/alpha-vantage.search.js';
import { MarketDataError } from '../dist/market-data/market-data.error.js';

const equity = {
  '1. symbol': 'BRK.B',
  '2. name': 'Berkshire Hathaway',
  '3. type': 'Equity',
  '4. region': 'United States',
  '8. currency': 'USD',
};

const etf = {
  ...equity,
  '1. symbol': 'SPY',
  '2. name': 'SPDR S&P 500 ETF Trust',
  '3. type': 'ETF',
};

afterEach(() => {
  jest.restoreAllMocks();
});

test('sends one encoded search and preserves the order of US stocks and ETFs', async () => {
  const request = jest.fn().mockResolvedValue(Response.json({
    bestMatches: [
      { ...equity, '4. region': 'Canada' },
      etf,
      { ...equity, '3. type': 'Mutual Fund' },
      equity,
    ],
  }));
  const client = new AlphaVantageClient('test-key', request);

  await expect(client.searchStocks('  S&P 500  ')).resolves.toEqual([
    { symbol: 'SPY', name: etf['2. name'], type: 'ETF', region: 'United States', currency: 'USD' },
    { symbol: 'BRK.B', name: equity['2. name'], type: 'STOCK', region: 'United States', currency: 'USD' },
  ]);
  expect(request).toHaveBeenCalledTimes(1);
  const [url, options] = request.mock.calls[0];
  expect(url.origin + url.pathname).toBe('https://www.alphavantage.co/query');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    function: 'SYMBOL_SEARCH',
    keywords: 'S&P 500',
    apikey: 'test-key',
  });
  expect(options.signal).toBeInstanceOf(AbortSignal);
});

test('keeps a valid symbol when the provider sends "null" as its name', () => {
  const body = JSON.stringify({
    bestMatches: [{ ...equity, '2. name': 'null' }],
  });
  expect(parseSearchResponse(body)).toMatchObject([
    { symbol: 'BRK.B', name: null },
  ]);
});

test('rejects blank searches before spending a request', async () => {
  const request = jest.fn();
  const client = new AlphaVantageClient('test-key', request);
  await expect(client.searchStocks('  ')).rejects.toThrow(RangeError);
  expect(request).not.toHaveBeenCalled();
});

test('returns an empty array for a successful search with no matches', async () => {
  const client = new AlphaVantageClient('test-key', async () => Response.json({ bestMatches: [] }));
  await expect(client.searchStocks('UNKNOWN')).resolves.toEqual([]);
});

test.each([
  ['HTTP 429', new Response(null, { status: 429 }), 'RATE_LIMITED'],
  ['HTTP 503', new Response(null, { status: 503 }), 'UNAVAILABLE'],
  ['daily quota', Response.json({ Information: 'Rate limit of 25 requests per day' }), 'RATE_LIMITED'],
  ['frequency limit', Response.json({ Note: 'API call frequency exceeded' }), 'RATE_LIMITED'],
  ['provider rejection', Response.json({ 'Error Message': 'Invalid API call' }), 'PROVIDER_ERROR'],
  ['unrelated notice', Response.json({ Information: 'Please supply a valid key' }), 'PROVIDER_ERROR'],
  ['invalid JSON', new Response('invalid'), 'INVALID_RESPONSE'],
  ['missing matches', Response.json({}), 'INVALID_RESPONSE'],
  ['invalid ticker', Response.json({ bestMatches: [{ ...etf, '1. symbol': null }] }), 'INVALID_RESPONSE'],
])('reports %s as a distinct failure', async (_, response, code) => {
  const client = new AlphaVantageClient('test-key', async () => response);
  await expect(client.searchStocks('SPY')).rejects.toMatchObject({ name: 'MarketDataError', code });
});

test('reports a timeout without waiting for the real deadline', async () => {
  jest.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
  const client = new AlphaVantageClient('test-key', async (_, { signal }) => signal.throwIfAborted());
  await expect(client.searchStocks('SPY')).rejects.toMatchObject({ code: 'TIMEOUT' });
});

test('reports a timeout if the deadline expires while reading the body', async () => {
  const controller = new AbortController();
  jest.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
  const request = async () => {
    const response = new Response();
    jest.spyOn(response, 'text').mockImplementation(async () => {
      controller.abort();
      controller.signal.throwIfAborted();
    });
    return response;
  };

  const result = requestAlphaVantage('test-key', { function: 'SYMBOL_SEARCH', keywords: 'SPY' }, request);
  await expect(result).rejects.toBeInstanceOf(MarketDataError);
  await expect(result).rejects.toMatchObject({ code: 'TIMEOUT' });
});

test('keeps the API key out of transport errors', async () => {
  const client = new AlphaVantageClient('test-key', async (url) => {
    throw new Error(`Cannot reach ${url}`);
  });
  await expect(client.searchStocks('SPY')).rejects.toMatchObject({
    code: 'UNAVAILABLE',
    message: 'Market data request failed: UNAVAILABLE',
  });
});
