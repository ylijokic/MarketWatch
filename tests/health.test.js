import { afterAll, describe, expect, test } from '@jest/globals';
import { resolvers } from '../dist/graphql/resolvers.js';
import { createServer } from '../dist/graphql/server.js';

test('the liveness resolver reports true', () => {
  expect(resolvers.Query.health()).toBe(true);
});

describe('GraphQL health query', () => {
  const server = createServer();

  afterAll(async () => {
    await server.stop();
  });

  test('returns the health field without errors', async () => {
    const { body } = await server.executeOperation({ query: 'query Health { health }' });

    expect(body.kind).toBe('single');
    expect(body.singleResult.errors).toBeUndefined();
    expect(body.singleResult.data).toEqual({ health: true });
  });

  test('rejects a selection set on the Boolean field', async () => {
    const { body } = await server.executeOperation({ query: '{ health { status } }' });

    expect(body.kind).toBe('single');
    expect(body.singleResult.data).toBeUndefined();
    expect(body.singleResult.errors[0].extensions.code).toBe('GRAPHQL_VALIDATION_FAILED');
  });
});
