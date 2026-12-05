/** Stored in the existing customization JSON, never in a separate database table. */
export interface HomeGalleryConfig {
  enabled: boolean;
  title: string;
  initialCount: number;
  batchSize: number;
  sort: 'newest' | 'price_asc' | 'price_desc';
  width: 'full' | 'wide' | 'boxed' | 'custom';
  customWidth: number;
  columnsMobile: number;
  columnsTablet: number;
  columnsDesktop: number;
}

export interface HomePageConfig {
  showPartnerStores: boolean;
  showCategoryDirectory: boolean;
  gallery: HomeGalleryConfig;
}

export const DEFAULT_HOME_PAGE: HomePageConfig = {
  showPartnerStores: false,
  showCategoryDirectory: false,
  gallery: { enabled: true, title: 'معرض المنتجات', initialCount: 10, batchSize: 10, sort: 'newest', width: 'wide', customWidth: 1200, columnsMobile: 2, columnsTablet: 3, columnsDesktop: 5 },
};
