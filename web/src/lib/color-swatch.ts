const NAMED_SWATCHES: Record<string, string> = {
  'أبيض': '#ffffff', 'white': '#ffffff',
  'أسود': '#202124', 'black': '#202124',
  'أحمر': '#b93c42', 'red': '#b93c42',
  'أزرق': '#3564a8', 'blue': '#3564a8',
  'أخضر': '#39804f', 'green': '#39804f',
  'أصفر': '#e0bd35', 'yellow': '#e0bd35',
  'برتقالي': '#d77730', 'orange': '#d77730',
  'وردي': '#cf829c', 'pink': '#cf829c',
  'بنفسجي': '#7652a5', 'purple': '#7652a5',
  'بني': '#79583e', 'brown': '#79583e',
  'رمادي': '#858b91', 'gray': '#858b91', 'grey': '#858b91',
  'كحلي': '#263957', 'navy': '#263957',
};

/** Only exact, curated names get a swatch; unknown values remain text-only. */
export function namedColorSwatch(value: string | null | undefined): string | null {
  if (!value) return null;
  return NAMED_SWATCHES[value.trim().toLocaleLowerCase('ar')] ?? null;
}
