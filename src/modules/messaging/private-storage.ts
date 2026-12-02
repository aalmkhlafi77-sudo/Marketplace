import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getUploadRoot } from '../../server/uploads.js';
import { AppError } from '../../shared/errors.js';

function isWithin(parent: string, candidate: string): boolean {
  return candidate === parent || candidate.startsWith(`${parent}${path.sep}`);
}

export async function getPrivateChatRoot(env: NodeJS.ProcessEnv = process.env, webRoot = 'web/dist'): Promise<string> {
  const configured = env.CHAT_PRIVATE_ROOT?.trim();
  if (!configured) throw new AppError(503, 'PRIVATE_STORAGE_UNAVAILABLE', 'private attachment storage is not configured');
  if (!path.isAbsolute(configured)) throw new AppError(503, 'PRIVATE_STORAGE_UNSAFE', 'private attachment storage must be an absolute path');
  const candidate = path.resolve(configured);
  const uploadRoot = path.resolve(getUploadRoot(env));
  const publicWebRoot = path.resolve(webRoot);
  if (isWithin(uploadRoot, candidate) || isWithin(publicWebRoot, candidate)) {
    throw new AppError(503, 'PRIVATE_STORAGE_UNSAFE', 'private attachment storage must be outside public static roots');
  }
  await fs.mkdir(candidate, { recursive: true, mode: 0o700 });
  const [realRoot, realUpload, realWeb] = await Promise.all([
    fs.realpath(candidate),
    fs.realpath(uploadRoot).catch(() => uploadRoot),
    fs.realpath(publicWebRoot).catch(() => publicWebRoot),
  ]);
  if (isWithin(realUpload, realRoot) || isWithin(realWeb, realRoot)) {
    throw new AppError(503, 'PRIVATE_STORAGE_UNSAFE', 'private attachment storage resolves inside a public static root');
  }
  await fs.chmod(realRoot, 0o700);
  return realRoot;
}

export function newPrivateStorageKey(): string {
  return randomUUID();
}

export function resolvePrivateChatFile(root: string, storageKey: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(storageKey)) {
    throw new AppError(404, 'ATTACHMENT_NOT_FOUND', 'attachment not found');
  }
  const target = path.resolve(root, storageKey);
  if (!target.startsWith(`${root}${path.sep}`)) throw new AppError(404, 'ATTACHMENT_NOT_FOUND', 'attachment not found');
  return target;
}
