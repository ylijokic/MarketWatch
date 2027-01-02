import { parseCalendarDate } from '../calendar-date.js';
import type { DailyBar, DailyPriceClient, TradingCalendar } from '../market-data.client.js';
import { MarketDataError } from '../market-data.error.js';
import { requestMarketData } from '../market-data.http.js';
import { parseBarsPage } from './alpaca.bars.js';
import { calendarWindow, latestCompletedSession, sipCutoff } from './alpaca.calendar.js';

// Fetches unadjusted daily bars from Alpaca's consolidated US market feed.
export class AlpacaClient implements DailyPriceClient, TradingCalendar {
  private readonly headers: HeadersInit;

  constructor(apiKeyId: string, secretKey: string, private readonly request: typeof fetch = fetch) {
    if (!apiKeyId.trim() || !secretKey.trim()) {
      throw new Error('ALPACA_API_KEY_ID and ALPACA_API_SECRET_KEY are required');
    }
    this.headers = {
      'APCA-API-KEY-ID': apiKeyId,
      'APCA-API-SECRET-KEY': secretKey,
    };
  }

  // Look up actual session closes instead of assuming every weekday is a trading day.
  async latestCompletedTradingDate(now: Date): Promise<string> {
    const url = new URL('https://paper-api.alpaca.markets/v2/calendar');
    url.search = new URLSearchParams(calendarWindow(now)).toString();
    const body = await requestMarketData(url, this.request, this.headers);
    return latestCompletedSession(body, now);
  }

  // Follow page tokens even when a page contains only one of the requested symbols.
  async getDailyBars(symbols: string[], from: string, to: string): Promise<DailyBar[]> {
    const tickers = new Set(symbols.map(symbol => symbol.trim().toUpperCase()));
    if (!tickers.size || [...tickers].some(ticker => !/^[A-Z0-9][A-Z0-9./-]*$/.test(ticker))) {
      throw new RangeError('Provide at least one valid stock or ETF ticker.');
    }
    if (!parseCalendarDate(from) || !parseCalendarDate(to) || from > to) {
      throw new RangeError('Provide an inclusive YYYY-MM-DD date range in ascending order.');
    }

    const end = `${to}T23:59:59Z`;
    const cutoff = sipCutoff(new Date());
    const params = new URLSearchParams({
      symbols: [...tickers].join(','),
      timeframe: '1Day',
      feed: 'sip',
      adjustment: 'raw',
      start: from,
      end: Date.parse(end) > cutoff.getTime() ? cutoff.toISOString() : end,
      limit: '10000',
    });
    const bars: DailyBar[] = [];
    const seenTokens = new Set<string>();
    const seenDays = new Set<string>();

    while (true) {
      const url = new URL('https://data.alpaca.markets/v2/stocks/bars');
      url.search = params.toString();
      const body = await requestMarketData(url, this.request, this.headers);
      const page = parseBarsPage(body);
      for (const bar of page.bars) {
        const key = `${bar.symbol}:${bar.tradingDate}`;
        if (!tickers.has(bar.symbol) || bar.tradingDate < from || bar.tradingDate > to || seenDays.has(key)) {
          throw new MarketDataError('INVALID_RESPONSE');
        }
        seenDays.add(key);
        bars.push(bar);
      }
      if (page.nextPageToken === null) {
        return bars;
      }
      if (seenTokens.has(page.nextPageToken)) {
        throw new MarketDataError('INVALID_RESPONSE');
      }
      seenTokens.add(page.nextPageToken);
      params.set('page_token', page.nextPageToken);
    }
  }
}
