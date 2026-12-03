export type AttributeValue = { attributeId: string; value: string };
export type AttributeSetting = { attributeId: string; showOnProduct: boolean; useInVariants: boolean };
export type CatalogAttribute = { id: string; name: string; slug: string; valueType: 'text' | 'number' | 'boolean' | 'select'; options: string[]; showOnProduct: boolean; useInFilters: boolean; useInVariants: boolean; categoryIds: string[]; displayType: string; optionMetadata: Record<string, { colorHex?: string; imagePath?: string }> };
export type Category = { id: string; parentId: string | null; name: string; slug: string };
export type CatalogOption = { id: string; name: string; slug?: string; symbol?: string };
import type { StoreEntitlementSummary } from './subscriptions';

export type EditorOptions = { categories: Category[]; attributes: CatalogAttribute[]; brands: CatalogOption[]; units: CatalogOption[]; currency: string; availabilityMode: 'quantity' | 'catalog'; storeStatus: string; limits: { variants: number; images: number; imageBytes: number }; subscription?: StoreEntitlementSummary };
export type VendorVariant = { id: string; sku: string; priceMinor: number; compareAtPriceMinor: number | null; color: string | null; size: string | null; stockOnHand: number | null; stockReserved: number | null; attributeValues: AttributeValue[] };
export type ProductImage = { id: string; path: string; position: number; variantId: string | null; colorValue: string | null };
export type VendorProduct = { id: string; title: string; slug: string; description: string; shortDescription: string; editorialStatus: string; reviewNote: string | null; productType: 'simple' | 'variable'; showPrice: boolean; availabilityState: string; categoryId: string | null; brandId: string | null; unitId: string | null; cityId: string | null; attributeSettings: AttributeSetting[] | null; createdAt: string; updatedAt: string; variants: VendorVariant[]; images: ProductImage[] };
export type ProductDetail = { product: VendorProduct; variants: VendorVariant[]; images: ProductImage[]; attributeValues: AttributeValue[] };
export type AttributeSelection = { enabled: boolean; values: string[]; showOnProduct: boolean; useInVariants: boolean };
export type AttributeSelections = Record<string, AttributeSelection>;
export type VariantDraft = { key: string; id?: string; sku: string; regularPrice: string; salePrice: string; color: string | null; size: string | null; stockOnHand: string; stockReserved: number | null; attributeValues: AttributeValue[] };
export const PRODUCT_STATUS_LABELS: Record<string, string> = { draft: 'مسودة', pending_review: 'قيد مراجعة المنتج', published: 'منشور', rejected: 'مرفوض', archived: 'مؤرشف' };
export const AVAILABILITY_LABELS: Record<string, string> = { available: 'متاح', coming_soon: 'قريباً', unavailable_hidden: 'غير متاح — مخفي' };
export type VendorStore = { id: string; name: string; slug: string; description: string; status: string; cityId: string | null; logoPath: string | null; coverPath: string | null; reviewNote: string | null; holdReason: string | null; contactChannels: Array<{ type: string; value: string }> };
export type DashboardSubscriptionSummary = {
  available: boolean;
  status: string | null;
  effectiveStatus?: string;
  planName?: string;
  maxProducts?: number | null;
  usedProducts?: number;
  remainingProducts?: number | null;
  excessProductsCount?: number;
  daysRemaining?: number | null;
  expiresAt?: string | null;
  canBePublic?: boolean;
  canMutateCatalog?: boolean;
  canCreateProducts?: boolean;
  blockCode?: string | null;
  blockReason?: string | null;
};
export type DashboardData = { store: VendorStore; operatingProfile: { availabilityMode: 'quantity' | 'catalog'; currency: string } | null; metrics: Record<string, number>; subscription: DashboardSubscriptionSummary };
export const STORE_STATUS_LABELS: Record<string, string> = { registered: 'مسجّل — أكمل الملف وقدّم الطلب', pending_review: 'طلب المتجر قيد مراجعة الإدارة', approved: 'معتمد — بانتظار تفعيل البيع', selling_enabled: 'المتجر مفعّل', on_hold: 'المتجر معلّق مؤقتاً', disabled: 'المتجر معطّل من الإدارة' };
export function productListReturnTo(value: string | null) { return value && /^\/seller\/products(?:\?[^#]*)?$/.test(value) ? value : '/seller/products'; }

export function categoryAncestors(categories: Category[], id: string): Set<string> {
  const result = new Set<string>();
  let current: string | null = id || null;
  while (current && !result.has(current)) { result.add(current); current = categories.find(category => category.id === current)?.parentId ?? null; }
  return result;
}
export function isAttributeInScope(attribute: CatalogAttribute, ancestors: Set<string>) { return !attribute.categoryIds.length || attribute.categoryIds.some(id => ancestors.has(id)); }
export function combinationKey(values: AttributeValue[], color?: string | null, size?: string | null) {
  return JSON.stringify([...values.map(item => [item.attributeId, item.value]), ...(color ? [['legacy-color', color]] : []), ...(size ? [['legacy-size', size]] : [])].sort(([a], [b]) => a!.localeCompare(b!)));
}
/** Counts before allocating any Cartesian combinations; the API's cap is authoritative. */
export function variantCombinations(axes: Array<{ attributeId: string; values: string[] }>, cap: number) {
  const count = axes.length ? axes.reduce((total, axis) => total * new Set(axis.values).size, 1) : 0;
  if (!Number.isSafeInteger(count) || count > cap) return { count, combinations: null };
  let combinations: AttributeValue[][] = axes.length ? [[]] : [];
  for (const axis of axes) combinations = combinations.flatMap(prefix => [...new Set(axis.values)].map(value => [...prefix, { attributeId: axis.attributeId, value }]));
  return { count, combinations };
}
