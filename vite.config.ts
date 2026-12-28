import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: { target: 'esnext', rollupOptions: { input: ['playfield.html', 'score.html'] } },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60000 },
});
