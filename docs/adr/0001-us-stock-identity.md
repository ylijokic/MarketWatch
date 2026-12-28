# 0001 — Identify US stocks and ETFs by ticker

MarketWatch covers US stocks and ETFs. Alpha Vantage search returns a region and symbol without a specific exchange identifier. We assume each normalized ticker identifies one instrument for the lifetime of this application.

## Decision

Use a unique uppercase ticker for lookup and a generated integer ID for relationships. Preserve punctuation such as the dot in `BRK.B`. The repository trims and uppercases input before querying. PostgreSQL enforces the stored format and uniqueness.

Using the ticker itself as a primary key would simplify lookups but repeat a variable-length string in every price and watchlist row. A composite exchange and ticker key would require listing data the search endpoint does not provide.

## Consequences

One stock can have one price per trading day, shared across watchlists. The model assumes tickers stay stable. If that assumption changes, we will need a reliable instrument identifier and a way to associate historical symbols with it before importing those records.
