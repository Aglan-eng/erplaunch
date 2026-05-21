/**
 * Vitest configuration for the web package.
 * Extends the Vite config aliases so `@/…` imports resolve
 * correctly in SSR test renders.
 */
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@ofoq/shared': path.resolve(__dirname, '../../packages/shared/src/index.ts'),
      '@ofoq/rule-engine': path.resolve(__dirname, '../../packages/rule-engine/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    globals: false,
  },
});
