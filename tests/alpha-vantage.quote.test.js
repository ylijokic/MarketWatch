import { expect, jest, test } from '@jest/globals';
import { AlphaVantageClient } from '../dist/market-data/alpha-vantage/alpha-vantage.client.js';

const quote = {
  '01. symbol': 'SPY',
  '02. open': '600.1000',
  '03. high': '602.5000',
  '04. low': '599.5000',
  '05. price': '601.2500',
  '06. volume': '12345678',
  '07. latest trading day': '2024-02-29',
  '08. previous close': '598.7500',
};

test('requests one end-of-day quote and maps the current session, including its close', async () => {
  const request = jest.fn().mockResolvedValue(Response.json({ 'Global Quote': quote }));
  const client = new AlphaVantageClient('test-key', request);

  await expect(client.getQuote('  spy ')).resolves.toEqual({
    symbol: 'SPY',
    tradingDate: '2024-02-29',
    price: '601.2500',
    open: '600.1000',
    high: '602.5000',
    low: '599.5000',
    close: '601.2500',
    volume: '12345678',
  });
  expect(request).toHaveBeenCalledTimes(1);
  const [url] = request.mock.calls[0];
  expect(Object.fromEntries(url.searchParams)).toEqual({
    function: 'GLOBAL_QUOTE',
    symbol: 'SPY',
    apikey: 'test-key',
  });
});

test('rejects an empty ticker without using a request', async () => {
  const request = jest.fn();
  const client = new AlphaVantageClient('test-key', request);
  await expect(client.getQuote('  ')).rejects.toThrow(RangeError);
  expect(request).not.toHaveBeenCalled();
});

test('returns null for an explicitly empty quote', async () => {
  const client = new AlphaVantageClient('test-key', async () => Response.json({ 'Global Quote': {} }));
  await expect(client.getQuote('UNKNOWN')).resolves.toBeNull();
});

test.each([
  ['missing quote', {}, 'INVALID_RESPONSE'],
  ['partial quote', { 'Global Quote': { '01. symbol': 'SPY' } }, 'INVALID_RESPONSE'],
  ['wrong ticker', { 'Global Quote': { ...quote, '01. symbol': 'IBM' } }, 'INVALID_RESPONSE'],
  ['invalid price', { 'Global Quote': { ...quote, '05. price': '12.3x' } }, 'INVALID_RESPONSE'],
  ['fractional volume', { 'Global Quote': { ...quote, '06. volume': '1.5' } }, 'INVALID_RESPONSE'],
  ['impossible date', { 'Global Quote': { ...quote, '07. latest trading day': '2025-02-29' } }, 'INVALID_RESPONSE'],
  ['quota notice', { Information: 'Rate limit of 25 requests per day' }, 'RATE_LIMITED'],
  ['provider error', { 'Error Message': 'Invalid API call' }, 'PROVIDER_ERROR'],
])('reports %s as an error', async (_, payload, code) => {
  const client = new AlphaVantageClient('test-key', async () => Response.json(payload));
  await expect(client.getQuote('SPY')).rejects.toMatchObject({ name: 'MarketDataError', code });
});
