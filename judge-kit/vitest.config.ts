import { defineConfig } from 'vitest/config'

// Engine tests are pure logic — node environment, no DOM.
// public/engine.public.test.ts is deliberately excluded: its import paths
// (./engine, ../data) only resolve once it is copied into an app repo at
// src/pricing/engine.public.test.ts (see FACILITATOR.md).
export default defineConfig({
  test: {
    environment: 'node',
    include: ['reference/src/**/*.test.ts'],
  },
})
