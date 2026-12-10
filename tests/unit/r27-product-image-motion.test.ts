import { describe, expect, it } from 'vitest';
import { customizationDocumentSchema, DEFAULT_CUSTOMIZATION } from '../../src/modules/customization/document.js';
import { DEFAULT_PRODUCT_IMAGE_MOTION } from '../../src/modules/customization/product-image-motion.js';

describe('R27 product image motion settings', () => {
  it('defaults older customization documents to the approved medium horizontal flip', () => {
    const { productImageMotion: _removed, ...legacy } = DEFAULT_CUSTOMIZATION;
    expect(customizationDocumentSchema.parse(legacy).productImageMotion).toEqual(DEFAULT_PRODUCT_IMAGE_MOTION);
  });
  it('round trips all supported effect, direction, speed and enabled combinations', () => {
    for (const effect of ['fade', 'flip']) for (const direction of ['right', 'left']) for (const speed of ['slow', 'medium', 'fast']) for (const enabled of [true, false]) {
      const productImageMotion = { effect, direction, speed, enabled };
      expect(customizationDocumentSchema.parse({ ...DEFAULT_CUSTOMIZATION, productImageMotion }).productImageMotion).toEqual(productImageMotion);
    }
  });
  it('rejects invalid settings and arbitrary CSS values', () => {
    for (const patch of [{ effect: 'rotate' }, { direction: 'up' }, { speed: '1ms' }, { enabled: 'yes' }, { css: 'arbitrary' }]) {
      expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, productImageMotion: { ...DEFAULT_PRODUCT_IMAGE_MOTION, ...patch } }).success).toBe(false);
    }
  });
});
