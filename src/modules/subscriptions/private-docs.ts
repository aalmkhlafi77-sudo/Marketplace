import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getUploadRoot } from '../../server/uploads.js';
import { AppError } from '../../shared/errors.js';

function isWithin(parent: string, candidate: string): boolean {
  const relative = path.relative(parent, candidate);
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`));
}

/**
 * Resolves the private directory for vendor verification documents.
 * Must NEVER reside inside public `uploads/` or `web/dist/`.
 */
export async function getPrivateVendorDocsRoot(
  env: NodeJS.ProcessEnv = process.env,
  webRoot = 'web/dist',
): Promise<string> {
  const configured = env.VENDOR_DOCS_PRIVATE_ROOT?.trim();
  if (!configured) {
    throw new AppError(
      503,
      'PRIVATE_VENDOR_DOCS_UNAVAILABLE',
      'private vendor document storage is not configured',
    );
  }

  if (!path.isAbsolute(configured)) {
    throw new AppError(
      503,
      'PRIVATE_VENDOR_DOCS_UNSAFE',
      'VENDOR_DOCS_PRIVATE_ROOT must be an absolute path',
    );
  }

  const candidate = path.resolve(configured);
  const uploadRoot = path.resolve(getUploadRoot(env));
  const publicWebRoot = path.resolve(webRoot);
  const chatSetting = env.CHAT_PRIVATE_ROOT?.trim();
  const chatRoot = chatSetting ? path.resolve(chatSetting) : undefined;
  const overlaps = (left: string, right: string) => isWithin(left, right) || isWithin(right, left);
  const isPublic = (root: string, upload: string, web: string) =>
    root.split(path.sep).some(segment => segment.toLowerCase() === 'public_html') ||
    [upload, web].some(publicRoot => overlaps(publicRoot, root));
  if (isPublic(candidate, uploadRoot, publicWebRoot) || (chatRoot && overlaps(candidate, chatRoot))) {
    throw new AppError(
      503,
      'PRIVATE_VENDOR_DOCS_UNSAFE',
      'private vendor document storage must be outside public static roots and the private chat root',
    );
  }

  await fs.mkdir(candidate, { recursive: true, mode: 0o700 });
  const [realRoot, realUpload, realWeb, realChat] = await Promise.all([
    fs.realpath(candidate),
    fs.realpath(uploadRoot).catch(() => uploadRoot),
    fs.realpath(publicWebRoot).catch(() => publicWebRoot),
    chatRoot ? fs.realpath(chatRoot).catch(() => chatRoot) : undefined,
  ]);
  if (isPublic(realRoot, realUpload, realWeb) || (realChat && overlaps(realRoot, realChat))) {
    throw new AppError(
      503,
      'PRIVATE_VENDOR_DOCS_UNSAFE',
      'private vendor document storage overlaps a public or chat storage root',
    );
  }
  await fs.chmod(realRoot, 0o700);
  return realRoot;
}

export function newVendorDocStorageKey(): string {
  return randomUUID();
}

export function resolvePrivateVendorDocFile(root: string, storageKey: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(storageKey)) {
    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'document not found');
  }
  const target = path.resolve(root, storageKey);
  if (!target.startsWith(`${root}${path.sep}`)) {
    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'document not found');
  }
  return target;
}

export function sniffVendorDocMime(bytes: Buffer): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (bytes.length >= 5 && bytes.toString('ascii', 0, 5) === '%PDF-') {
    return 'application/pdf';
  }
  return null;
}

export function sanitizeVendorDocFilename(name: string): string {
  const basename = path.basename(name.replaceAll('\\', '/'));
  const cleaned = basename.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 180);
  return cleaned || 'document';
}
