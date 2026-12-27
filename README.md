# MarketWatch API

MarketWatch is a GraphQL API for tracking stocks, ETFs, prices and personal watchlists. The API exposes a liveness query. Phase 2 adds a market data client that can be exercised independently of GraphQL and PostgreSQL.

## Local development

Use Node.js 22.18+ within Node 22 or 24.11+ within Node 24, npm, and Docker with Compose v2 for the database. Start Docker before running Compose.

```sh
npm ci
cp -n .env.example .env
npm test
npm start
```

The API listens on `127.0.0.1:4000` by default. The test script builds the TypeScript first. After editing source files, run `npm run build` and restart the API. Use `npm run typecheck` to check types without writing build output.

## GraphQL

Send a POST request to the root endpoint from a second terminal.

```sh
curl -sS http://127.0.0.1:4000/ \
  -H 'Content-Type: application/json' \
  -d '{"query":"query Health { health }"}'
```

Expected response

```json
{"data":{"health":true}}
```

A successful response confirms that the server can execute GraphQL. A database outage leaves this result unchanged. This allows a process supervisor to distinguish a failed API process from an unavailable dependency.

### How the request reaches the resolver

1. `curl -d` sends a POST. The JSON content type tells Apollo's HTTP handler how to decode the body. The resulting object has a `query` property whose value is the string `query Health { health }`.
2. Apollo uses GraphQL to parse the string and validate the requested fields against `src/graphql/schema.ts`. `Health` names the operation. The field inside the braces is `health` on the root type `Query`.
3. The executor calls `resolvers.Query.health` from `src/graphql/resolvers.ts`. It returns `true`, which satisfies the schema's non-null Boolean type.
4. GraphQL puts the value under `data.health`. Apollo sends that result as JSON. Try changing the operation to `query Health { alive: health }` to see the same resolver return its value under `data.alive`.

## Market data search

The shared contract and errors live in `src/market-data/`. Each provider gets its own directory so its client, HTTP handling and response mapping stay together.

- `market-data.client.ts` defines the client interface and the shape of a search result.
- `market-data.error.ts` defines the shared error class and codes.
- `alpha-vantage/alpha-vantage.client.ts` validates the query and requests one [symbol search](https://www.alphavantage.co/documentation/#symbolsearch) per non-empty query.
- `alpha-vantage/alpha-vantage.http.ts` builds the URL, checks HTTP status and reads the response body.
- `alpha-vantage/alpha-vantage.search.ts` checks for provider notices, validates the JSON and maps eligible matches in provider order.

Search maps `Equity` to `STOCK` and `ETF` to `ETF`. The US filter uses the provider's region field. Confirming a specific exchange will require additional listing data.

The client preserves a valid symbol when Alpha Vantage sends the string `"null"` for its name. The returned name is then `null`. A successful search with no eligible matches returns an empty array. The client reports provider failures, quota limits, timeouts and invalid responses as errors. The five-second timeout covers the request and body read. There are no automatic retries.

Run `npm test` to exercise the client with simulated responses. For an optional live check, add `ALPHA_VANTAGE_API_KEY` to your local `.env` using a [free API key](https://www.alphavantage.co/support/#api-key). Each search uses one request from the standard free quota of 25 per day.

```sh
npm run build
node --env-file=.env --input-type=module <<'JS'
import { AlphaVantageClient } from './dist/market-data/alpha-vantage/alpha-vantage.client.js';
const client = new AlphaVantageClient(process.env.ALPHA_VANTAGE_API_KEY);
console.table(await client.searchStocks('SPY'));
JS
```

## PostgreSQL and Prisma

The health query and Jest suite can run independently of PostgreSQL. To verify the database separately, run these commands from the project root.

```sh
docker compose config --quiet
docker compose up -d --wait
npx prisma validate
echo 'SELECT 1;' | npx prisma db execute --stdin
```

Compose maps host port 5433 to PostgreSQL port 5432 inside the container. The `postgres_data` volume persists across `docker compose down`. The database image sets the initial password when it creates the data directory. If you change the example password before first startup, update both `POSTGRES_PASSWORD` and the password in `DATABASE_URL` in your ignored `.env` file. URL-encode special characters in the URL.

Prisma reads `prisma.config.ts` to locate the schema and connection URL. Validation checks the schema locally. The SQL command tests the actual connection and credentials. The schema currently declares only the PostgreSQL datasource. We will review Stock, PriceHistory, Watchlist and WatchlistStock before creating migrations.

## Architecture and testing

The local deployment runs Node on the host and PostgreSQL in Compose. AWS deployment is deferred to Phase 7.

MarketWatch uses a modular monolith. One Node process keeps local debugging simple and lets related database changes share a transaction. Modules share a release cycle and a process failure can affect every feature. We’ll revisit that tradeoff when scheduled price updates need independent scaling or failure isolation.

GraphQL owns the public contract. As features grow, services will coordinate business rules, repositories will own Prisma queries, and a market data adapter will translate provider responses into application types. The health resolver returns a constant, so it has no business logic to delegate.

Use `docs/adr/` for decisions where the alternatives and tradeoffs matter to future changes. For example, how we identify stocks across exchanges will affect database uniqueness, provider mapping and the GraphQL API.

- `src/index.ts` validates the port and starts Apollo's standalone HTTP listener.
- `src/graphql/` contains the schema, resolvers and server factory.
- `tests/health.test.js` checks the resolver directly and executes valid and invalid GraphQL operations in memory. The HTTP example above tests the listener separately.

The stack uses strict TypeScript, Node ES modules, Apollo Server 6, GraphQL 17, PostgreSQL 16, Prisma 7 and Jest 30. Jest runs the compiled modules using Node's experimental VM modules flag. The npm overrides select patched transitive dependencies for the Prisma CLI and Jest. Revisit them when upstream releases incorporate those fixes.
