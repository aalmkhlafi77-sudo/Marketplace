import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getUploadRoot, resolveUploadPath, uploadKey } from '../../src/server/uploads.js';

describe('persistent upload root', () => {
  it('keeps public keys stable while resolving files under configured UPLOAD_ROOT', () => {
    const env = { UPLOAD_ROOT: path.resolve('/srv/marketplace/media') } as NodeJS.ProcessEnv;
    const key = uploadKey('products', 'safe-image.webp');
    expect(key).toBe('uploads/products/safe-image.webp');
    expect(getUploadRoot(env)).toBe(path.resolve('/srv/marketplace/media'));
    expect(resolveUploadPath(key, env)).toBe(path.join(env.UPLOAD_ROOT!, 'products', 'safe-image.webp'));
  });

  it('rejects traversal, absolute paths, and malformed managed keys', () => {
    const env = { UPLOAD_ROOT: '/srv/marketplace/media' } as NodeJS.ProcessEnv;
    for (const key of ['../secret', '/uploads/file', 'uploads/../secret', 'uploads/products/../../secret', 'uploads//file']) {
      expect(() => resolveUploadPath(key, env)).toThrow();
    }
    expect(() => uploadKey('../products', 'id.png')).toThrow();
    expect(() => uploadKey('products', '../id.png')).toThrow();
  });
});
