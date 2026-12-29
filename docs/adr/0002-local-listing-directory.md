# 0002 — Import a local US listing directory

Alpha Vantage offers both per-query symbol search and a CSV of active US stocks and ETFs. With the standard free quota, a few searches can consume the same daily budget needed to verify selected tickers.

## Decision

Import the active listing CSV into PostgreSQL and use it for local search and ticker verification. Keep `Listing` separate from `Stock` so the directory can be refreshed independently of saved stocks and their price history. Use the normalized ticker as the directory key and default currency to USD.

## Tradeoffs

One import replaces many provider calls. We now own search ranking and refresh timing. A newly listed instrument may be missing until the next import. The initial importer runs manually. A later scheduled job can use the same repository.

Alpaca's asset directory groups stocks and ETFs under US equities. Alpha Vantage's listing file gives us the distinction needed by the existing `StockType` enum. We plan to use Alpaca for daily price bars.
