export const PRODUCT_IMAGE_EFFECTS = ['fade', 'flip'] as const;
export const PRODUCT_IMAGE_DIRECTIONS = ['right', 'left'] as const;
export const PRODUCT_IMAGE_SPEEDS = ['slow', 'medium', 'fast'] as const;

export interface ProductImageMotionConfig {
  effect: typeof PRODUCT_IMAGE_EFFECTS[number];
  direction: typeof PRODUCT_IMAGE_DIRECTIONS[number];
  speed: typeof PRODUCT_IMAGE_SPEEDS[number];
  enabled: boolean;
}

export const DEFAULT_PRODUCT_IMAGE_MOTION: ProductImageMotionConfig = {
  effect: 'flip', direction: 'right', speed: 'medium', enabled: true,
};
