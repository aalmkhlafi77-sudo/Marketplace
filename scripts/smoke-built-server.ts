import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { resolveUploadPath, uploadKey } from '../src/server/uploads.js';

const port = Number(process.env.PORT ?? 4011);
const origin = `http://127.0.0.1:${port}`;
const mediaKey = uploadKey('products', `${randomUUID()}.png`);
const diskPath = resolveUploadPath(mediaKey);
const mediaBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 77, 65, 82, 73, 65, 68, 66]);
await mkdir(path.dirname(diskPath), { recursive: true });
await writeFile(diskPath, mediaBytes, { flag: 'wx' });

const child: ChildProcess = spawn(process.execPath, ['server.js'], {
  env: process.env,
  stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = '';
const capture = (chunk: Buffer) => {
  logs = (logs + chunk.toString()).slice(-12_000);
};
child.stdout?.on('data', capture);
child.stderr?.on('data', capture);

function waitForExit(): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once('exit', () => resolve());
  });
}

try {
  let ready = false;
  // Bound cold Windows startup below CI's 30-second process limit. The DB,
  // SPA and persistent-media acceptance assertions remain unchanged.
  const startupDeadline = Date.now() + 20_000;
  while (Date.now() < startupDeadline) {
    if (child.exitCode !== null || child.signalCode !== null) break;
    try {
      const response = await fetch(`${origin}/health`, { signal: AbortSignal.timeout(800) });
      const health = await response.json() as { status?: string; database?: string };
      if (response.ok && health.status === 'ok' && health.database === 'ok') {
        ready = true;
        break;
      }
    } catch {
      // The process may still be starting; include its logs if it exits below.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!ready) throw new Error(`compiled server did not become healthy. Output:\n${logs}`);

  const home = await fetch(`${origin}/`, { signal: AbortSignal.timeout(3_000) });
  const html = await home.text();
  if (!home.ok || !html.toLowerCase().includes('<!doctype html>')) {
    throw new Error(`compiled server SPA check failed: ${home.status}. Output:\n${logs}`);
  }
  const brands = await fetch(`${origin}/api/brands`, { signal: AbortSignal.timeout(3_000) });
  const brandPayload = await brands.json() as { brands?: unknown[] };
  if (!brands.ok || !Array.isArray(brandPayload.brands)) {
    throw new Error(`compiled server API check failed: ${brands.status}`);
  }
  const media = await fetch(`${origin}/${mediaKey}`, { signal: AbortSignal.timeout(3_000) });
  const servedBytes = Buffer.from(await media.arrayBuffer());
  if (!media.ok || !servedBytes.equals(mediaBytes)) {
    throw new Error(`compiled server UPLOAD_ROOT check failed: ${media.status}`);
  }
  console.log('[compiled-server] MariaDB /health, built SPA, /api/brands, and persistent UPLOAD_ROOT checks passed');
} catch (error) {
  console.error(error);
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  console.log(`::error title=compiled-server-smoke::${message.replace(/[\r\n]/g, ' ')}`);
  process.exitCode = 1;
} finally {
  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGTERM');
    await Promise.race([waitForExit(), new Promise((resolve) => setTimeout(resolve, 3_000))]);
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  }
  await unlink(diskPath).catch(() => undefined);
}
