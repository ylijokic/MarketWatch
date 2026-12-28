export type MarketDataErrorCode =
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'UNAVAILABLE'
  | 'PROVIDER_ERROR'
  | 'INVALID_RESPONSE';

// Gives callers a consistent error code across market data providers.
export class MarketDataError extends Error {
  constructor(readonly code: MarketDataErrorCode) {
    super(`Market data request failed: ${code}`);
    this.name = 'MarketDataError';
  }
}
