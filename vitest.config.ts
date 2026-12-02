import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: {
    include: ['src/game/**/*.test.ts', 'src/world/**/*.test.ts', 'src/beacon/**/*.test.ts', 'src/notifications/**/*.test.ts', 'tests/**/*.test.ts'],
    environment: 'node',
  },
});
