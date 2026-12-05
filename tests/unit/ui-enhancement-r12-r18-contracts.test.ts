import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_HOME_PAGE } from '../../src/modules/customization/home-page.js';

const root = resolve(__dirname, '../..');
const read = (relPath: string) => readFileSync(resolve(root, relPath), 'utf8');

describe('UI Enhancement R12–R18 Contracts', () => {
  it('R12: embeds CinematicCategoryCarousel overlay inside lead Hero without section title and keeps fallback outside hero', () => {
    const home = read('web/src/pages/Home.tsx');
    const carousel = read('web/src/components/CinematicCategoryCarousel.tsx');
    expect(carousel).toContain("variant = 'default'");
    expect(carousel).toContain('is-hero-overlay');
    expect(home).toContain('withFloatingCats && renderHeroFloatingCategories()');
    expect(home).toContain('variant="hero-overlay"');
    expect(home).toContain('!floatCarouselInHero');

    const css = read('web/src/styles/storefront-ui.css');
    expect(css).toContain('.cinematic-cat-carousel.is-hero-overlay');
    expect(css).toContain('background: transparent !important');
  });

  it('R13: repositions Hero content copy and media controls cleanly without colliding with floating categories', () => {
    const css = read('web/src/styles/storefront-ui.css');
    expect(css).toContain('.custom-home-hero.is-lead-hero.has-hero-floating-categories.custom-home-block');
    expect(css).toContain('.custom-home-hero.is-lead-hero.has-hero-floating-categories:is(.hero-mode-background, .hero-mode-carousel) .custom-home-copy');
    expect(css).toContain('.custom-home-hero.is-lead-hero.has-hero-floating-categories:is(.hero-mode-background, .hero-mode-carousel) .custom-hero-media-controls');
  });

  it('R14: enforces exact primary filter sequence (City -> Category -> Store -> Brand -> Availability) in desktop toolbar and mobile drawer', () => {
    const desktopFilters = read('web/src/components/UnifiedCatalogFilters.tsx');
    const toolbarSlice = desktopFilters.slice(desktopFilters.indexOf('discovery-toolbar'));
    const cityIdx = toolbarSlice.indexOf('<span>المدينة</span>');
    const catIdx = toolbarSlice.indexOf('<span>التصنيف</span>');
    const storeIdx = toolbarSlice.indexOf('<span>المتجر</span>');
    const brandIdx = toolbarSlice.indexOf('<span>العلامة التجارية</span>');
    const stateIdx = toolbarSlice.indexOf('<span>حالة التوفر</span>');

    expect(cityIdx).toBeGreaterThan(-1);
    expect(cityIdx).toBeLessThan(catIdx);
    expect(catIdx).toBeLessThan(storeIdx);
    expect(storeIdx).toBeLessThan(brandIdx);
    expect(brandIdx).toBeLessThan(stateIdx);

    const mobileDrawer = read('web/src/components/MobileFilterDrawer.tsx');
    const mCityIdx = mobileDrawer.indexOf('<span>المدينة</span>');
    const mCatIdx = mobileDrawer.indexOf('<span>التصنيف</span>');
    const mStoreIdx = mobileDrawer.indexOf('<span>المتجر</span>');
    const mBrandIdx = mobileDrawer.indexOf('<span>العلامة التجارية</span>');
    const mStateIdx = mobileDrawer.indexOf('<span>حالة التوفر</span>');

    expect(mCityIdx).toBeGreaterThan(-1);
    expect(mCityIdx).toBeLessThan(mCatIdx);
    expect(mCatIdx).toBeLessThan(mStoreIdx);
    expect(mStoreIdx).toBeLessThan(mBrandIdx);
    expect(mBrandIdx).toBeLessThan(mStateIdx);
  });

  it('R15: defaults the optional home sections to hidden while retaining their renderers and independent routes', () => {
    const home = read('web/src/pages/Home.tsx');
    expect(DEFAULT_HOME_PAGE.showPartnerStores).toBe(false);
    expect(DEFAULT_HOME_PAGE.showCategoryDirectory).toBe(false);
    expect(home).toContain("s.type === 'partner-carousel' && !homePage.showPartnerStores");
    expect(home).toContain('homePage.showCategoryDirectory');
    expect(home).toContain('CategoryHierarchyStrip');
    expect(home).toContain('store-discovery');

    const catalogBar = read('web/src/components/CatalogDiscoveryBar.tsx');
    expect(catalogBar).toContain('CategoryHierarchyStrip');
  });

  it('R16: renders expanded product gallery ("معرض المنتجات") at the end of Home with incremental load more and /products link', () => {
    const home = read('web/src/pages/Home.tsx') + read('web/src/components/HomeProductGallery.tsx');
    expect(home).toContain('home-product-gallery');
    expect(home).toContain('id="home-product-gallery-heading">{config.title}');
    expect(DEFAULT_HOME_PAGE.gallery.title).toBe('معرض المنتجات');
    expect(home).toContain('loadMoreGalleryProducts');
    expect(home).toContain('عرض المزيد');
    expect(home).toContain('كل المنتجات');
  });

  it('R17: upgrades mobile sidebar drawer navigation with icons and synced active underline state', () => {
    const header = read('web/src/components/SiteHeader.tsx');
    expect(header).toContain('MobileDrawerIcon');
    expect(header).toContain('mobile-drawer-link');
    expect(header).toContain('aria-current={');
    expect(header).toContain('is-current');

    const css = read('web/src/styles/storefront-ui.css');
    expect(css).toContain('.mobile-drawer-nav a.mobile-drawer-link.is-current::after');
  });

  it('R18: displays exact designer credit link in SiteFooter bottom bar', () => {
    const footer = read('web/src/components/SiteFooter.tsx');
    expect(footer).toContain('تصميم وتطوير — عبدالله المخلافي © 2026');
    expect(footer).toContain('https://almkhlafi.carpetbazar.org/');
    expect(footer).toContain('target="_blank"');
    expect(footer).toContain('rel="noopener noreferrer"');
  });
});
