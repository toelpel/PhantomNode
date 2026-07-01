import { defineConfig } from 'vitest/config';

// Engines under src/engine/* are plain TS (no React, no DOM), so the default
// node environment is enough. UI/component tests can add jsdom later.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.{test,spec}.ts'],
    // Store tests share the Zustand store singletons; running test files in
    // parallel workers races their module init. Serial files keep it green.
    fileParallelism: false,
  },
});
