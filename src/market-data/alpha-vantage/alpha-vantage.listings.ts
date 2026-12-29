import { parse } from 'csv-parse/sync';
import type { Listing, ListingDirectory } from '../market-data.client.js';
import { MarketDataError } from '../market-data.error.js';
import { parseAlphaVantageResponse } from './alpha-vantage.response.js';

const HEADER = 'symbol,name,exchange,assetType,ipoDate,delistingDate,status';

// Validates the active directory before any database writes can begin.
export function parseListingResponse(body: string): ListingDirectory {
  if (body.trimStart().startsWith('{')) {
    // Alpha Vantage sends JSON for quota notices even when the endpoint returns CSV.
    parseAlphaVantageResponse(body);
    throw new MarketDataError('INVALID_RESPONSE');
  }

  let rows: string[][];
  try {
    rows = parse(body, { bom: true, skip_empty_lines: true, trim: true });
  } catch {
    throw new MarketDataError('INVALID_RESPONSE');
  }

  const header = rows.shift();
  if (header?.join(',') !== HEADER || header.length !== 7) {
    throw new MarketDataError('INVALID_RESPONSE');
  }

  const listings: Listing[] = [];
  const skippedSymbols: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const [ticker, name, exchange, assetType, , , status] = row;
    const symbol = ticker?.toUpperCase();
    if (!symbol || !exchange || status !== 'Active' || seen.has(symbol)) {
      throw new MarketDataError('INVALID_RESPONSE');
    }
    if (assetType !== 'Stock' && assetType !== 'ETF') {
      throw new MarketDataError('INVALID_RESPONSE');
    }
    seen.add(symbol);

    // Match the Stock table's ticker constraint so every result can be saved.
    if (!/^[A-Z0-9][A-Z0-9./-]*$/.test(symbol)) {
      skippedSymbols.push(symbol);
      continue;
    }
    listings.push({
      symbol,
      name: !name || name === 'null' ? null : name,
      exchange,
      type: assetType === 'Stock' ? 'STOCK' : 'ETF',
      currency: 'USD',
    });
  }

  if (!listings.length) {
    throw new MarketDataError('INVALID_RESPONSE');
  }
  return { listings, skippedSymbols };
}
