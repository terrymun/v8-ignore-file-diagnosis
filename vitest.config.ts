import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts'],
      reporter: ['json', 'text'],
      reportsDirectory: './coverage',
      // Count even files that are imported but whose lines aren't executed.
      all: true,
    },
  },
});
