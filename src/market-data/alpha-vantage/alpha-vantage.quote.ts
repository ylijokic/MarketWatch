import type { StockQuote } from '../market-data.client.js';
import { MarketDataError } from '../market-data.error.js';
import { isRecord } from '../market-data.response.js';
import { parseAlphaVantageResponse, readField } from './alpha-vantage.response.js';

function readPrice(quote: Record<string, unknown>, key: string): string {
  const value = readField(quote, key);
  if (!/^\d+(\.\d+)?$/.test(value)) {
    throw new MarketDataError('INVALID_RESPONSE');
  }
  return value;
}

// Maps a single end-of-day quote, returning null only for an explicitly empty quote.
export function parseQuoteResponse(body: string, requestedSymbol: string): StockQuote | null {
  const quote = parseAlphaVantageResponse(body)['Global Quote'];
  if (!isRecord(quote)) {
    throw new MarketDataError('INVALID_RESPONSE');
  }
  if (Object.keys(quote).length === 0) {
    return null;
  }

  const symbol = readField(quote, '01. symbol');
  const tradingDate = readField(quote, '07. latest trading day');
  const volume = readField(quote, '06. volume');
  if (symbol.toUpperCase() !== requestedSymbol || !/^\d+$/.test(volume)) {
    throw new MarketDataError('INVALID_RESPONSE');
  }

  // Date parsing can roll an invalid day into the next month, so check the round trip.
  const date = new Date(`${tradingDate}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== tradingDate) {
    throw new MarketDataError('INVALID_RESPONSE');
  }

  const price = readPrice(quote, '05. price');
  return {
    symbol,
    tradingDate,
    price,
    open: readPrice(quote, '02. open'),
    high: readPrice(quote, '03. high'),
    low: readPrice(quote, '04. low'),
    // The default quote is end-of-day. "08. previous close" belongs to the prior session.
    close: price,
    volume,
  };
}
