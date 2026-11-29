import { existsSync } from 'node:fs';

const requiredArtifacts = ['dist/src/server/main.js', 'web/dist/index.html'];
const missing = requiredArtifacts.filter((file) => !existsSync(file));
if (missing.length) {
  console.error(
    `[start] Missing build artifact(s): ${missing.join(', ')}. Run npm install (which builds the app) or npm run build before starting.`,
  );
  process.exit(1);
}

// Keep a stable Hostinger entrypoint without top-level await or build-on-start.
// Installation builds the artifacts once; restarts execute only the server.
void import('./dist/src/server/main.js').catch((error) => {
  console.error('[start] Server startup failed:', error);
  process.exitCode = 1;
});
