import { expect, type Page } from '@playwright/test';

/** Assert the approved responsive surface, then expose the actual mobile controls. */
export async function openCatalogFilters(page: Page) {
  const form = page.getByRole('form', { name: 'فلاتر المنتجات الموحدة' });
  if ((page.viewportSize()?.width ?? 1024) > 768) {
    await expect(form).toBeVisible();
    return form;
  }
  await expect(page.locator('.unified-filters-form')).toBeHidden();
  const trigger = page.getByRole('button', { name: /^فتح فلاتر البحث/ });
  await expect(trigger).toBeVisible();
  await trigger.click();
  const drawer = page.getByRole('dialog', { name: 'خيارات البحث والسمات' });
  await expect(drawer).toBeVisible();
  await expect.poll(async () => {
    const bounds = (await drawer.boundingBox())!;
    return Math.round(bounds.x + bounds.width);
  }).toBe(page.viewportSize()!.width);
  await expect(drawer.locator('.mobile-filter-apply-cta')).toBeVisible();
  return drawer;
}
