import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    // The build also compiles the tests into dist.
    include: ['src/**/*.test.ts'],
  },
})
