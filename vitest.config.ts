import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    globalSetup: ['tests/support/global-setup.ts'],
    environment: 'node',
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // Real-PostgreSQL integration tests share one test database:
    // run files sequentially to keep assertions deterministic.
    fileParallelism: false,
    pool: 'forks',
  },
});
