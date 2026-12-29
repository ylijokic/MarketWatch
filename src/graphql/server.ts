import { ApolloServer } from '@apollo/server';
import { resolvers, type GraphQLContext } from './resolvers.js';
import { typeDefs } from './schema.js';

export function createServer(): ApolloServer<GraphQLContext> {
  return new ApolloServer<GraphQLContext>({ typeDefs, resolvers });
}
