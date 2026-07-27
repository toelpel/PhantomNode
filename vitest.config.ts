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
    // …and serialising alone does not RESET those singletons between tests, so
    // state leaks across files and makes the suite order-dependent. This setup
    // file restores every store + engine singleton to its pristine state before
    // each test — the suite is order-independent (verify with --sequence.shuffle).
    setupFiles: ['./src/test/setup.ts'],
  },
});
