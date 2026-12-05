import type { ButtonHTMLAttributes, CSSProperties } from 'react';
import { useCustomization } from '../contexts/CustomizationContext';
import { DEFAULT_FILTER_BUTTON } from '../../../src/modules/customization/filter-button';

export default function FilterTrigger({ className = '', style, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const { customization } = useCustomization();
  const config = { ...DEFAULT_FILTER_BUTTON, ...customization?.filterButton };
  return <button {...props} className={`${className} filter-trigger${config.effectsEnabled ? ' has-filter-effects' : ''}`}
    style={{ '--filter-text': config.textColor, '--filter-icon': config.iconColor, '--filter-glow': config.glowColor,
      '--filter-opacity': `${config.glassOpacity}%`, ...style } as CSSProperties} />;
}
