import { namedColorSwatch } from '../lib/color-swatch';

export interface ConfigAttribute {
  name: string;
  slug: string;
  valueType: string;
  values: string[];
  displayType: 'select' | 'buttons' | 'color' | 'image';
  showOnProduct: boolean;
  useInFilters: boolean;
  useInVariants: boolean;
  swatchSize: 'small' | 'medium' | 'large';
  optionMetadata: Record<string, { colorHex?: string; imagePath?: string }>;
}

export interface ConfigVariant {
  id: string;
  sku: string;
  color: string | null;
  size: string | null;
  priceMinor: number | null;
  compareAtPriceMinor?: number | null;
  inStock: boolean | null;
  attributeValues: Array<{
    attributeId: string;
    name: string;
    slug: string;
    value: string;
    displayType: string;
    optionMetadata: Record<string, { colorHex?: string; imagePath?: string }>;
  }>;
}

export interface VariantDimension {
  key: string;
  name: string;
  displayType: 'select' | 'buttons' | 'color' | 'image';
  swatchSize: 'small' | 'medium' | 'large';
  values: string[];
  optionMetadata: Record<string, { colorHex?: string; imagePath?: string }>;
}

export function getVariantDimValue(variant: ConfigVariant, key: string): string {
  if (key === 'color') {
    return variant.color ?? variant.attributeValues.find((a) => a.slug === 'color')?.value ?? '';
  }
  if (key === 'size') {
    return variant.size ?? variant.attributeValues.find((a) => a.slug === 'size')?.value ?? '';
  }
  return variant.attributeValues.find((a) => a.slug === key)?.value ?? '';
}

export function buildVariantDimensions(
  variants: ConfigVariant[],
  productAttributes: ConfigAttribute[],
): VariantDimension[] {
  const dims: VariantDimension[] = [];
  const seenKeys = new Set<string>();

  const pushDim = (
    key: string,
    name: string,
    displayType: VariantDimension['displayType'],
    swatchSize: VariantDimension['swatchSize'],
    optionMetadata: Record<string, { colorHex?: string; imagePath?: string }>,
  ) => {
    const orderedVals: string[] = [];
    for (const v of variants) {
      const val = getVariantDimValue(v, key);
      if (val && !orderedVals.includes(val)) orderedVals.push(val);
    }
    if (!orderedVals.length) return;
    seenKeys.add(key);
    dims.push({ key, name, displayType, swatchSize, values: orderedVals, optionMetadata });
  };

  const colorAttr = productAttributes.find((a) => a.slug === 'color');
  const colorMeta: Record<string, { colorHex?: string; imagePath?: string }> = { ...(colorAttr?.optionMetadata ?? {}) };
  for (const v of variants) {
    const va = v.attributeValues.find((a) => a.slug === 'color');
    if (va) Object.assign(colorMeta, va.optionMetadata);
  }
  pushDim(
    'color',
    colorAttr?.name ?? 'اللون',
    colorAttr?.displayType === 'image' ? 'image' : 'color',
    colorAttr?.swatchSize ?? 'medium',
    colorMeta,
  );

  const sizeAttr = productAttributes.find((a) => a.slug === 'size');
  pushDim(
    'size',
    sizeAttr?.name ?? 'المقاس',
    sizeAttr?.displayType ?? 'buttons',
    sizeAttr?.swatchSize ?? 'medium',
    sizeAttr?.optionMetadata ?? {},
  );

  for (const attr of productAttributes) {
    if (!attr.useInVariants || seenKeys.has(attr.slug)) continue;
    pushDim(attr.slug, attr.name, attr.displayType, attr.swatchSize, attr.optionMetadata ?? {});
  }

  for (const v of variants) {
    for (const va of v.attributeValues) {
      if (seenKeys.has(va.slug)) continue;
      const dt = (['select', 'buttons', 'color', 'image'].includes(va.displayType) ? va.displayType : 'buttons') as VariantDimension['displayType'];
      pushDim(va.slug, va.name, dt, 'medium', va.optionMetadata ?? {});
    }
  }

  return dims;
}

export function resolveMatchedVariant(
  variants: ConfigVariant[],
  dimensions: VariantDimension[],
  selection: Record<string, string>,
): ConfigVariant | null {
  if (!variants.length) return null;
  if (!dimensions.length) return variants[0] ?? null;
  const allSelected = dimensions.every((d) => Boolean(selection[d.key]));
  if (!allSelected) return null;
  return (
    variants.find((v) => dimensions.every((d) => getVariantDimValue(v, d.key) === selection[d.key])) ??
    null
  );
}

export default function VariableConfigurator({
  productType,
  dimensions,
  variants,
  productAttributes,
  selection,
  onChangeSelection,
}: {
  productType: 'simple' | 'variable';
  dimensions: VariantDimension[];
  variants: ConfigVariant[];
  productAttributes: ConfigAttribute[];
  selection: Record<string, string>;
  onChangeSelection: (next: Record<string, string>) => void;
}) {
  // Simple product with optional shared single/non-variant color/size hints
  if (productType === 'simple') {
    const simpleColor = productAttributes.find((a) => a.slug === 'color' && a.useInVariants && a.values.length > 0);
    const simpleSize = productAttributes.find((a) => a.slug === 'size' && a.useInVariants && a.values.length > 0);
    if (!simpleColor && !simpleSize) return null;

    return (
      <div className="pdp-configurator">
        {simpleColor && (
          <div className="pdp-attr-block pdp-dim-group">
            <div className="pdp-attr-head pdp-dim-head">
              <span className="pdp-attr-label pdp-dim-label">{simpleColor.name}</span>
              {selection.color && <strong className="pdp-attr-chosen pdp-dim-selected">{selection.color}</strong>}
            </div>
            <div className={`pdp-swatch-row swatch-${simpleColor.swatchSize}`}>
              {simpleColor.values.map((val) => {
                const hex = simpleColor.optionMetadata?.[val]?.colorHex ?? namedColorSwatch(val);
                const imgPath = simpleColor.optionMetadata?.[val]?.imagePath;
                const active = selection.color === val;
                return (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={active}
                    className={`pdp-color-btn${active ? ' is-selected is-active' : ''}`}
                    onClick={() => onChangeSelection({ ...selection, color: val })}
                    title={val}
                  >
                    {simpleColor.displayType === 'image' && imgPath ? (
                      <img src={imgPath.startsWith('/') ? imgPath : `/${imgPath}`} alt="" className="pdp-swatch-img pdp-image-swatch-thumb" />
                    ) : hex ? (
                      <span className="pdp-swatch-dot pdp-color-dot" style={{ backgroundColor: hex }} aria-hidden="true" />
                    ) : null}
                    <span>{val}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {simpleSize && (
          <div className="pdp-attr-block pdp-dim-group">
            <div className="pdp-attr-head pdp-dim-head">
              <span className="pdp-attr-label pdp-dim-label">{simpleSize.name}</span>
              {selection.size && <strong className="pdp-attr-chosen pdp-dim-selected">{selection.size}</strong>}
            </div>
            <div className="pdp-pill-row">
              {simpleSize.values.map((val) => {
                const active = selection.size === val;
                return (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={active}
                    className={`pdp-size-btn${active ? ' is-selected is-active' : ''}`}
                    onClick={() => onChangeSelection({ ...selection, size: val })}
                  >
                    {val}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (!dimensions.length) return null;

  const isOptionCompatible = (dimKey: string, val: string): boolean => {
    const dimIdx = dimensions.findIndex((d) => d.key === dimKey);
    // Primary dimension (index 0) is always selectable if any variant carries it
    if (dimIdx === 0) {
      return variants.some((v) => v.inStock !== false && getVariantDimValue(v, dimKey) === val);
    }
    // Secondary dimensions check against all currently selected higher-priority (or other) dimensions
    return variants.some((v) => {
      if (v.inStock === false || getVariantDimValue(v, dimKey) !== val) return false;
      for (let i = 0; i < dimIdx; i++) {
        const prevDim = dimensions[i]!;
        const prevVal = selection[prevDim.key];
        if (prevVal && getVariantDimValue(v, prevDim.key) !== prevVal) return false;
      }
      return true;
    });
  };

  const selectOption = (dimKey: string, val: string) => {
    const dimIdx = dimensions.findIndex((d) => d.key === dimKey);
    const next: Record<string, string> = { ...selection, [dimKey]: val };

    // Find a valid variant matching `next`; if none (e.g. changed Color), snap subsequent dimensions to a valid real variant
    const exactExists = variants.some((v) =>
      v.inStock !== false && dimensions.every((d) => !next[d.key] || getVariantDimValue(v, d.key) === next[d.key]),
    );
    if (!exactExists) {
      const candidate = variants.find((v) => v.inStock !== false && getVariantDimValue(v, dimKey) === val && dimensions.slice(0, dimIdx).every(d => !next[d.key] || getVariantDimValue(v, d.key) === next[d.key]));
      if (candidate) {
        for (let i = dimIdx + 1; i < dimensions.length; i++) {
          const d = dimensions[i]!;
          next[d.key] = getVariantDimValue(candidate, d.key);
        }
      }
    }
    onChangeSelection(next);
  };

  const missingDimensions = dimensions.filter((d) => !selection[d.key]);

  return (
    <div className="pdp-configurator">
      {dimensions.map((dim) => {
        const chosen = selection[dim.key] ?? '';
        const isColorDim = dim.displayType === 'color' || dim.key === 'color';

        return (
          <div className="pdp-attr-block pdp-dim-group" key={dim.key}>
            <div className="pdp-attr-head pdp-dim-head">
              <span className="pdp-attr-label pdp-dim-label">{dim.name}</span>
              {chosen ? (
                <strong className="pdp-attr-chosen pdp-dim-selected">{chosen}</strong>
              ) : (
                <span className="pdp-attr-prompt">اختر {dim.name}</span>
              )}
            </div>

            {dim.displayType === 'select' ? (
              <select
                className="pdp-attr-select pdp-select-input"
                aria-label={dim.name}
                value={chosen}
                onChange={(e) => selectOption(dim.key, e.target.value)}
              >
                <option value="">اختر {dim.name}</option>
                {dim.values.map((val) => {
                  const compatible = isOptionCompatible(dim.key, val);
                  return (
                    <option key={val} value={val} disabled={!compatible}>
                      {val}{!compatible ? ' (غير متاح مع الاختيار الحالي)' : ''}
                    </option>
                  );
                })}
              </select>
            ) : isColorDim || dim.displayType === 'image' ? (
              <div className={`pdp-swatch-row swatch-${dim.swatchSize}`} role="group" aria-label={dim.name}>
                {dim.values.map((val) => {
                  const compatible = isOptionCompatible(dim.key, val);
                  const active = chosen === val;
                  const meta = dim.optionMetadata[val];
                  const imgPath = meta?.imagePath;
                  const hex = meta?.colorHex ?? namedColorSwatch(val);

                  return (
                    <button
                      key={val}
                      type="button"
                      disabled={!compatible}
                      aria-pressed={active}
                      title={!compatible ? `${val} — غير متاح مع الاختيار الحالي` : val}
                      className={`pdp-color-btn${active ? ' is-selected is-active' : ''}${!compatible ? ' is-unavailable is-disabled' : ''}`}
                      onClick={() => selectOption(dim.key, val)}
                    >
                      {imgPath ? (
                        <img src={imgPath.startsWith('/') ? imgPath : `/${imgPath}`} alt="" className="pdp-swatch-img pdp-image-swatch-thumb" />
                      ) : hex ? (
                        <span className="pdp-swatch-dot pdp-color-dot" style={{ backgroundColor: hex }} aria-hidden="true" />
                      ) : null}
                      <span>{val}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="pdp-pill-row" role="group" aria-label={dim.name}>
                {dim.values.map((val) => {
                  const compatible = isOptionCompatible(dim.key, val);
                  const active = chosen === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      disabled={!compatible}
                      aria-pressed={active}
                      title={!compatible ? `${val} — غير متاح مع الاختيار الحالي` : val}
                      className={`pdp-size-btn${active ? ' is-selected is-active' : ''}${!compatible ? ' is-unavailable is-disabled' : ''}`}
                      onClick={() => selectOption(dim.key, val)}
                    >
                      {val}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      {missingDimensions.length > 0 && (
        <p className="pdp-incomplete-notice pdp-combo-alert" role="status">
          يرجى تحديد {missingDimensions.map((d) => d.name).join(' و ')} لعرض السعر والتوفر والتواصل المباشر.
        </p>
      )}
    </div>
  );
}
