import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

// Creates a PostgreSQL client that the caller can share across repositories.
export function createDatabase(connectionString: string): PrismaClient {
  if (!connectionString.trim()) {
    throw new Error('A PostgreSQL connection URL is required');
  }

  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}
