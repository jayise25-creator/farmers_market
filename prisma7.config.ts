import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'node_modules/.bin/ts-node.cmd --project apps/api/tsconfig.json --transpile-only prisma/seed/system-configuration.ts',
  },
  datasource: { url: env('DATABASE_URL') },
});
