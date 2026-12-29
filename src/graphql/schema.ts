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

  type Query {
    """Whether the API can execute a GraphQL query."""
    health: Boolean!
    """Search active US stocks and ETFs by ticker prefix or name. Returns up to 20 matches."""
    searchStocks(query: String!): [Listing!]!
  }
`;
