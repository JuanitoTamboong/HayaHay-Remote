import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { autoRemoteServer } from './server/viteRemotePlugin';

export default defineConfig({
  plugins: [react(), autoRemoteServer()],
  server: {
    host: '0.0.0.0',
    port: 5174,
  },
});