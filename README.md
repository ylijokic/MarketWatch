# MarketWatch API

MarketWatch tracks US stocks and ETFs. The GraphQL API supports searching, saving and looking up stocks. A separate command imports the active US listing directory from Alpha Vantage into PostgreSQL for local search.

## Run locally

Use Node.js 22.18+ (22.x) or 24.11+ (24.x) and npm. Run these commands from the project root.

```sh
npm ci
cp -n .env.example .env
npm run build
npm start
```

Send a query from another terminal. The API listens on `127.0.0.1:4000` by default.

```sh
curl -sS http://127.0.0.1:4000/ \
  -H 'Content-Type: application/json' \
  -d '{"query":"query Health { health }"}'
```

Expected response with or without PostgreSQL running

```json
{"data":{"health":true}}
```

## Search stocks and ETFs

After importing listings, search by ticker or name. The query reads PostgreSQL without contacting Alpha Vantage or saving stocks.

```sh
curl -sS http://127.0.0.1:4000/ \
  -H 'Content-Type: application/json' \
  -d '{"query":"query FindStocks($query: String!) { searchStocks(query: $query) { symbol name type exchange currency } }","variables":{"query":"SPY"}}'
```

Search ignores case and surrounding whitespace. It returns up to 20 listings, ordered by exact ticker, ticker prefix, then name substring. Ties sort by ticker. Names can be null. Blank input returns `BAD_USER_INPUT` and no matches return an empty list.

## Save and look up a stock

Save an exact ticker from the imported directory. Repeating the mutation returns the existing stock with the same ID. The record is shared across users.

```sh
curl -sS http://127.0.0.1:4000/ \
  -H 'Content-Type: application/json' \
  -d '{"query":"mutation SaveStock($symbol: String!) { saveStock(symbol: $symbol) { id symbol name type currency } }","variables":{"symbol":"SPY"}}'
```

The mutation returns `STOCK_NOT_FOUND` if a valid ticker is missing from both `Stock` and `Listing`. A malformed ticker returns `BAD_USER_INPUT`.

`stock` reads the saved records in `Stock` by ticker. It ignores case and surrounding whitespace. A listing that has yet to be saved returns `{"data":{"stock":null}}`. A malformed ticker returns `BAD_USER_INPUT`.

```sh
curl -sS http://127.0.0.1:4000/ \
  -H 'Content-Type: application/json' \
  -d '{"query":"query StockDetails($symbol: String!) { stock(symbol: $symbol) { id symbol name type currency } }","variables":{"symbol":"SPY"}}'
```

## Read daily prices

Set `ALPACA_API_KEY_ID` and `ALPACA_API_SECRET_KEY` in `.env`. The [Alpaca client](src/market-data/alpaca/alpaca.client.ts) fetches unadjusted daily OHLCV from the consolidated US feed. Supply an inclusive date range of completed sessions. Dates use New York time. Prices and volume are strings.

```sh
npm run build
node --env-file=.env --input-type=module <<'JS'
import { AlpacaClient } from './dist/market-data/alpaca/alpaca.client.js';
const client = new AlpacaClient(process.env.ALPACA_API_KEY_ID, process.env.ALPACA_API_SECRET_KEY);
const bars = await client.getDailyBars(['SPY'], '2026-01-01', '2026-12-31');
console.log(bars.length, bars.at(-1));
JS
```

This example calls Alpaca directly. The client follows page tokens and rejects the entire request if a page fails.

The [price history repository](src/prices/price-history.repository.ts) saves bars for one stock in a transaction. It returns the number of rows inserted or corrected. Replaying identical data returns zero. The GraphQL refresh and history operations are pending.

## Set up PostgreSQL and import listings

Choose one PostgreSQL 16 setup.

- **Docker Compose** uses the defaults in `.env.example`. Start Docker and run `docker compose up -d --wait`. The database listens on host port 5433.
- **Postgres.app** uses port 5432 by default. Start the server, create a `marketwatch` database, and set `DATABASE_URL` in `.env` to your local connection URL. For a default passwordless local account, use `postgresql://YOUR_USERNAME@127.0.0.1:5432/marketwatch?schema=public`.

Set `ALPHA_VANTAGE_API_KEY` in `.env` using your [API key](https://www.alphavantage.co/support/#api-key), then run:

```sh
npx prisma migrate deploy
npm run listings:import
```

Each import uses one [listing request](https://www.alphavantage.co/documentation/#listing-status). It validates the CSV before replacing the directory in one transaction. Run the import again to refresh it. The command reports unsupported tickers and checks database access before contacting Alpha Vantage.

## Tests

```sh
npm run typecheck
npm test
```

The tests mock Alpha Vantage and Alpaca. To include PostgreSQL tests for stock and price persistence, search ranking and GraphQL saves, set `TEST_DATABASE_URL` to a separate database. With the default Compose settings, create it once and run:

```sh
docker compose exec postgres createdb -U marketwatch marketwatch_test
export TEST_DATABASE_URL='postgresql://marketwatch:local_dev_only@127.0.0.1:5433/marketwatch_test?schema=public'
DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy
npm test
```

## Architecture

MarketWatch runs as a modular monolith using TypeScript, Node.js, Apollo Server, Prisma and PostgreSQL. The API and import command share the database layer. The [schema](prisma/schema.prisma) defines three tables.

- `Listing` holds the [active US directory](docs/adr/0002-local-listing-directory.md) by ticker. The CSV omits currency, so the importer assigns USD.
- `Stock` holds saved stocks and ETFs with a [unique uppercase ticker](docs/adr/0001-us-stock-identity.md) and an internal ID.
- `PriceHistory` stores daily OHLCV by stock ID and trading date. Prices use `NUMERIC(20,8)` and volume uses `BIGINT`.

The current local setup runs Node on the host. AWS deployment is planned for Phase 7.
