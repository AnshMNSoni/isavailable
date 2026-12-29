import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'skills/isavailable/scripts',
    emptyOutDir: true,
    target: 'node18',
    lib: {
      entry: resolve(__dirname, 'src/cli/check.ts'),
      formats: ['es'],
      fileName: () => 'check.mjs',
    },
    rollupOptions: {
      external: (id) => id.startsWith('node:'),
    },
    minify: false,
  },
});
