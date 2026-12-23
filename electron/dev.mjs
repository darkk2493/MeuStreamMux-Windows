import { spawn } from 'node:child_process';
import electron from 'electron';
import { createServer } from 'vite';
import config from '../vite.config.mjs';

const vite = await createServer({
  ...config, configFile: false, server: { host: '127.0.0.1', port: 5173, strictPort: true }
});
await vite.listen();
const child = spawn(electron, ['.'], {
  stdio: 'inherit',
  env: { ...process.env, MUX_DEV_URL: 'http://127.0.0.1:5173/' }
});
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => child.kill());
child.on('error', async error => { console.error(error.message); await vite.close(); process.exitCode = 1; });
child.on('exit', async code => { await vite.close(); process.exitCode = code ?? 0; });
