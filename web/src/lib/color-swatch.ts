const NAMED_SWATCHES: Record<string, string> = {
  'أبيض': '#ffffff', 'white': '#ffffff',
  'أسود': '#1c1f1d', 'black': '#1c1f1d',
  'أحمر': '#b93c42', 'red': '#b93c42',
  'أزرق': '#3564a8', 'blue': '#3564a8',
  'أخضر': '#1b4d3e', 'green': '#1b4d3e',
  'زمردي': '#155e47', 'emerald': '#155e47',
  'زيتي': '#556b2f', 'olive': '#556b2f',
  'أصفر': '#e0bd35', 'yellow': '#e0bd35',
  'ذهبي': '#c8a951', 'gold': '#c8a951',
  'فضي': '#b8bec2', 'silver': '#b8bec2',
  'نحاسي': '#b87333', 'copper': '#b87333', 'bronze': '#8c6239', 'برونزي': '#8c6239',
  'برتقالي': '#d77730', 'orange': '#d77730',
  'عنبر': '#b4692c', 'amber': '#b4692c',
  'وردي': '#cf829c', 'pink': '#cf829c',
  'بنفسجي': '#7652a5', 'purple': '#7652a5',
  'بني': '#6b442a', 'brown': '#6b442a',
  'بيج': '#d8c3a5', 'beige': '#d8c3a5',
  'كريمي': '#f1e8d8', 'cream': '#f1e8d8', 'عاجي': '#f4efe6', 'ivory': '#f4efe6',
  'رمادي': '#858b91', 'gray': '#858b91', 'grey': '#858b91',
  'كحلي': '#263957', 'navy': '#263957',
  'سماوي': '#5d9ec9', 'sky': '#5d9ec9',
  'تركواز': '#2e8b8b', 'turquoise': '#2e8b8b',
  'عنابي': '#722634', 'خمري': '#722634', 'burgundy': '#722634', 'maroon': '#722634',
};

/** Curated semantic swatch lookup; unknown values remain text-only unless configured in optionMetadata. */
export function namedColorSwatch(value: string | null | undefined): string | null {
  if (!value) return null;
  const clean = value.trim().toLocaleLowerCase('ar');
  if (NAMED_SWATCHES[clean]) return NAMED_SWATCHES[clean];
  // Match compound color names such as "أخضر زمردي" or "ذهبي عتيق"
  for (const [key, hex] of Object.entries(NAMED_SWATCHES)) {
    if (clean.includes(key)) return hex;
  }
  return null;
}
