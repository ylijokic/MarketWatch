export const typeDefs = `
  enum StockType {
    STOCK
    ETF
  }

  type Listing {
    symbol: String!
    name: String
    type: StockType!
    exchange: String!
    currency: String!
  }

  type Stock {
    id: ID!
    symbol: String!
    name: String
    type: StockType!
    currency: String!
  }

  type DailyBar {
    symbol: String!
    tradingDate: String!
    open: String!
    high: String!
    low: String!
    close: String!
    volume: String!
  }

  type Query {
    """Whether the API can execute a GraphQL query."""
    health: Boolean!
    """Search active US stocks and ETFs by ticker prefix or name. Returns up to 20 matches."""
    searchStocks(query: String!): [Listing!]!
    """Look up a saved stock or ETF by ticker. Returns null if it has not been saved."""
    stock(symbol: String!): Stock
    """Read stored unadjusted daily bars in ascending order, including both YYYY-MM-DD endpoints."""
    priceHistory(symbol: String!, from: String!, to: String!): [DailyBar!]!
  }

  type PriceRefresh {
    symbol: String!
    from: String!
    to: String!
    barsFetched: Int!
    rowsChanged: Int!
  }

  type Mutation {
    """Save an exact ticker from the US listing directory or return the existing stock."""
    saveStock(symbol: String!): Stock!
    """Refresh unadjusted daily prices for a saved stock or ETF through the last completed session."""
    refreshPrices(symbol: String!): PriceRefresh!
  }
`;
