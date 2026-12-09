import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/journeyFixture/**/*.test.mjs'],
    globalSetup: ['./test/journeyFixture/globalSetup.mjs'],
    testTimeout: 300000,
    hookTimeout: 300000,
    // A slow CI runner can time one test out; retry it there instead of failing the run.
    retry: process.env.CI ? 2 : 0,
    maxWorkers: 1,
    fileParallelism: false,
  },
});
