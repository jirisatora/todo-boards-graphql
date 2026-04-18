import { config as dotenvConfig } from 'dotenv';
import { defineConfig } from '@mikro-orm/postgresql';

dotenvConfig({
  path: process.env.NODE_ENV === 'test' ? '.env.test' : '.env',
  override: process.env.NODE_ENV === 'test',
});

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL environment variable is not set');
}

export default defineConfig({
  clientUrl: databaseUrl,
  entities: ['dist/**/*.entity.js'],
  entitiesTs: ['src/**/*.entity.ts'],
  migrations: {
    path: 'dist/db/migrations',
    pathTs: 'src/db/migrations',
    tableName: 'mikro_orm_migrations',
  },
  discovery: {
    warnWhenNoEntities: false,
  },
  debug: process.env.NODE_ENV === 'development',
});

