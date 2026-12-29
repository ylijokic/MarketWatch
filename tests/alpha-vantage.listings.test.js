import { expect, jest, test } from '@jest/globals';
import { AlphaVantageClient } from '../dist/market-data/alpha-vantage/alpha-vantage.client.js';
import { parseListingResponse } from '../dist/market-data/alpha-vantage/alpha-vantage.listings.js';

const header = 'symbol,name,exchange,assetType,ipoDate,delistingDate,status';
const apple = 'AAPL,Apple Inc,NASDAQ,Stock,1980-12-12,null,Active';
const spy = 'SPY,SPDR S&P 500 ETF Trust,NYSE,ETF,1993-01-29,null,Active';

test('downloads and maps the active directory in one request', async () => {
  const request = jest.fn().mockResolvedValue(new Response([header, apple, spy].join('\r\n')));
  const client = new AlphaVantageClient('test-key', request);

  await expect(client.getActiveListings()).resolves.toEqual({
    listings: [
      { symbol: 'AAPL', name: 'Apple Inc', exchange: 'NASDAQ', type: 'STOCK', currency: 'USD' },
      { symbol: 'SPY', name: 'SPDR S&P 500 ETF Trust', exchange: 'NYSE', type: 'ETF', currency: 'USD' },
    ],
    skippedSymbols: [],
  });
  expect(request).toHaveBeenCalledTimes(1);
  const [url] = request.mock.calls[0];
  expect(Object.fromEntries(url.searchParams)).toEqual({
    function: 'LISTING_STATUS',
    state: 'active',
    apikey: 'test-key',
  });
});

test('handles quoted names, missing names and unsupported symbols', () => {
  const body = [
    header,
    'abc,"Example, Inc.",NYSE,Stock,2020-01-01,null,Active',
    'BRK.B,,NYSE,Stock,2020-01-01,null,Active',
    'XYZ,null,NYSE,ETF,2020-01-01,null,Active',
    'NXT(EXP20091224),Example,NASDAQ,Stock,2023-02-09,null,Active',
  ].join('\n');

  expect(parseListingResponse(body)).toMatchObject({
    listings: [
      { symbol: 'ABC', name: 'Example, Inc.' },
      { symbol: 'BRK.B', name: null },
      { symbol: 'XYZ', name: null },
    ],
    skippedSymbols: ['NXT(EXP20091224)'],
  });
});

test.each([
  ['empty file', ''],
  ['header only', header],
  ['unexpected header', header.replace('assetType', 'type') + '\n' + apple],
  ['incomplete final row', [header, apple, 'SPY,SPDR'].join('\n')],
  ['duplicate ticker', [header, apple, apple.replace('AAPL', 'aapl')].join('\n')],
  ['unknown type', [header, apple.replace('Stock', 'Mutual Fund')].join('\n')],
  ['inactive listing', [header, apple.replace('Active', 'Delisted')].join('\n')],
])('rejects %s before import', (_, body) => {
  expect(() => parseListingResponse(body)).toThrow('INVALID_RESPONSE');
});

test('recognizes JSON quota notices in place of CSV', () => {
  const body = JSON.stringify({ Information: 'Rate limit of 25 requests per day' });
  expect(() => parseListingResponse(body)).toThrow('RATE_LIMITED');
});
