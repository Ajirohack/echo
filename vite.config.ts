import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  root: 'src/renderer',
  publicDir: '../../assets',
  build: {
    outDir: '../../build/renderer',
    emptyOutDir: true,
    sourcemap: true,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'src/renderer/index.html'),
      },
    },
  },
  resolve: {
    alias: [
      {
        find: '@catalyst/design-system/styles',
        replacement: path.resolve(__dirname, 'catalyst-design-system/styles'),
      },
      {
        find: '@catalyst/design-system',
        replacement: path.resolve(__dirname, 'catalyst-design-system/src'),
      },
      { find: '@', replacement: path.resolve(__dirname, 'src/renderer') },
      { find: '@/main', replacement: path.resolve(__dirname, 'src/main') },
      { find: '@/renderer', replacement: path.resolve(__dirname, 'src/renderer') },
      { find: '@/preload', replacement: path.resolve(__dirname, 'src/preload') },
    ],
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  optimizeDeps: {
    include: ['react', 'react-dom'],
  },
  css: {
    devSourcemap: true,
  },
});
