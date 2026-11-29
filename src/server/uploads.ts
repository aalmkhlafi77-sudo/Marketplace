import path from 'node:path';

const PUBLIC_ROOT = 'uploads';

/** Filesystem root is deployment-configurable; the public/database key stays stable. */
export function getUploadRoot(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.UPLOAD_ROOT?.trim();
  return path.resolve(configured || PUBLIC_ROOT);
}

export function uploadKey(folder: string, filename: string): string {
  if (!/^[a-z0-9_-]+$/i.test(folder) || !/^[a-z0-9][a-z0-9._-]*$/i.test(filename) || filename.includes('..')) {
    throw new Error('invalid managed upload key');
  }
  return path.posix.join(PUBLIC_ROOT, folder, filename);
}

/** Resolve only managed `/uploads/<folder>/<file>` keys, rejecting traversal. */
export function resolveUploadPath(key: string, env: NodeJS.ProcessEnv = process.env): string {
  const normalized = key.replaceAll('\\', '/');
  if (!normalized.startsWith(`${PUBLIC_ROOT}/`) || normalized.includes('\0')) {
    throw new Error('invalid managed upload path');
  }
  const relative = normalized.slice(PUBLIC_ROOT.length + 1);
  const segments = relative.split('/');
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    throw new Error('invalid managed upload path');
  }
  const root = getUploadRoot(env);
  const target = path.resolve(root, relative);
  if (!target.startsWith(`${root}${path.sep}`)) throw new Error('managed upload path escapes UPLOAD_ROOT');
  return target;
}
