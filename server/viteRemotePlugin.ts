// server/viteRemotePlugin.ts
import type { Plugin } from 'vite';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

let child: ChildProcess | null = null;

export function autoRemoteServer(): Plugin {
  return {
    name: 'hayahay-auto-remote-server',
    apply: 'serve',
    configureServer(server) {
      const __filename = fileURLToPath(import.meta.url);
      const __dirname = path.dirname(__filename);
      const scriptPath = path.resolve(__dirname, 'remoteServer.js');

      if (!child) {
        child = spawn(process.execPath, [scriptPath], { stdio: 'inherit' });
        child.on('exit', () => { child = null; });
      }

      server.httpServer?.once('close', () => {
        try { child?.kill(); } catch {}
        child = null;
      });
    },
  };
}