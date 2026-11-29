import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolveUploadPath } from '../../src/server/uploads.js';
import { createHarness, type Harness } from '../support/harness.js';
import { bootstrapCatalogWorld, enableVendor, multipartFile, PNG_BYTES, type World } from '../support/fixtures.js';

let h: Harness;
let world: World;
let storeId: string;
let categoryId: string;
let brandId: string;
let unitId: string;
let attributeId: string;
let originAttributeId: string;
let productId: string;

const catalogProfile = {
  availabilityMode: 'catalog',
  commerceMode: 'direct_contact',
  revenueMode: 'subscription',
  commissionBps: null,
  shippingEnabled: false,
  paymentMethods: [],
};

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
  world = await bootstrapCatalogWorld(h, catalogProfile);
  const vendor = await enableVendor(h, world.adminCookie, 'admin-catalog', 'admin-catalog-store', world.cityId);
  storeId = vendor.storeId;
});

afterAll(async () => {
  await h.close();
});

describe('M02 admin catalog management', () => {
  it('requires admin authorization for catalog reads and writes', async () => {
    expect((await h.app.inject({ method: 'GET', url: '/api/admin/products' })).statusCode).toBe(401);
    expect((await h.app.inject({ method: 'POST', url: '/api/admin/brands', payload: { name: 'No', slug: 'no-brand' } })).statusCode).toBe(401);
  });

  it('manages category tree, brand, unit, and typed attributes in MariaDB', async () => {
    const root = await h.app.inject({
      method: 'PATCH', url: `/api/admin/categories/${world.categoryId}`,
      headers: { cookie: world.adminCookie }, payload: { icon: '✦' },
    });
    expect(root.statusCode).toBe(200);
    const child = await h.app.inject({
      method: 'POST', url: '/api/admin/categories', headers: { cookie: world.adminCookie },
      payload: { name: 'منسوجات', slug: 'admin-textiles', parentId: world.categoryId, icon: '◈', position: 2 },
    });
    expect(child.statusCode).toBe(201);
    expect(child.json().category.parentId).toBe(world.categoryId);
    categoryId = child.json().category.id;
    const selfCycle = await h.app.inject({
      method: 'PATCH', url: `/api/admin/categories/${categoryId}`,
      headers: { cookie: world.adminCookie }, payload: { parentId: categoryId },
    });
    expect(selfCycle.statusCode).toBe(400);
    expect(selfCycle.json().error.code).toBe('CATEGORY_CYCLE');
    const parentCycle = await h.app.inject({
      method: 'PATCH', url: `/api/admin/categories/${world.categoryId}`,
      headers: { cookie: world.adminCookie }, payload: { parentId: categoryId },
    });
    expect(parentCycle.statusCode).toBe(400);
    expect(parentCycle.json().error.code).toBe('CATEGORY_CYCLE');
    const categoryImage = multipartFile('file', 'category.png', 'image/png', PNG_BYTES);
    const categoryUpload = await h.app.inject({ method: 'POST', url: `/api/admin/categories/${categoryId}/image`, headers: { ...categoryImage.headers, cookie: world.adminCookie }, payload: categoryImage.payload });
    expect(categoryUpload.statusCode).toBe(200);
    const categoryImagePath = categoryUpload.json().imagePath as string;
    expect(fs.existsSync(resolveUploadPath(categoryImagePath))).toBe(true);
    const publicCategories = await h.app.inject({ method: 'GET', url: '/api/categories' });
    expect(publicCategories.json().categories.find((item: { id: string }) => item.id === categoryId)).toMatchObject({ icon: '◈', imagePath: categoryImagePath });
    const replacementCategoryImage = multipartFile('file', 'category-new.png', 'image/png', PNG_BYTES);
    const categoryReplacement = await h.app.inject({ method: 'POST', url: `/api/admin/categories/${categoryId}/image`, headers: { ...replacementCategoryImage.headers, cookie: world.adminCookie }, payload: replacementCategoryImage.payload });
    expect(categoryReplacement.statusCode).toBe(200);
    const replacementCategoryPath = categoryReplacement.json().imagePath as string;
    expect(replacementCategoryPath).not.toBe(categoryImagePath);
    expect(fs.existsSync(resolveUploadPath(categoryImagePath))).toBe(false);
    expect(fs.existsSync(resolveUploadPath(replacementCategoryPath))).toBe(true);
    expect((await h.app.inject({ method: 'DELETE', url: `/api/admin/categories/${categoryId}/image`, headers: { cookie: world.adminCookie } })).statusCode).toBe(204);
    expect(fs.existsSync(resolveUploadPath(replacementCategoryPath))).toBe(false);

    const brand = await h.app.inject({
      method: 'POST', url: '/api/admin/brands', headers: { cookie: world.adminCookie },
      payload: { name: 'علامة تجريبية', slug: 'demo-brand' },
    });
    expect(brand.statusCode).toBe(201);
    brandId = brand.json().brand.id;
    expect((await h.app.inject({ method: 'GET', url: '/api/admin/brands', headers: { cookie: world.adminCookie } })).json().brands).toHaveLength(1);
    const brandLogo = multipartFile('file', 'brand.png', 'image/png', PNG_BYTES);
    const brandUpload = await h.app.inject({ method: 'POST', url: `/api/admin/brands/${brandId}/logo`, headers: { ...brandLogo.headers, cookie: world.adminCookie }, payload: brandLogo.payload });
    expect(brandUpload.statusCode).toBe(200);
    const brandLogoPath = brandUpload.json().logoPath as string;
    expect(fs.existsSync(resolveUploadPath(brandLogoPath))).toBe(true);
    const replacementBrandLogo = multipartFile('file', 'brand-new.png', 'image/png', PNG_BYTES);
    const brandReplacement = await h.app.inject({ method: 'POST', url: `/api/admin/brands/${brandId}/logo`, headers: { ...replacementBrandLogo.headers, cookie: world.adminCookie }, payload: replacementBrandLogo.payload });
    expect(brandReplacement.statusCode).toBe(200);
    const replacementBrandPath = brandReplacement.json().logoPath as string;
    expect(replacementBrandPath).not.toBe(brandLogoPath);
    expect(fs.existsSync(resolveUploadPath(brandLogoPath))).toBe(false);
    expect(fs.existsSync(resolveUploadPath(replacementBrandPath))).toBe(true);
    expect((await h.app.inject({ method: 'DELETE', url: `/api/admin/brands/${brandId}/logo`, headers: { cookie: world.adminCookie } })).statusCode).toBe(204);
    expect(fs.existsSync(resolveUploadPath(replacementBrandPath))).toBe(false);

    const unit = await h.app.inject({
      method: 'POST', url: '/api/admin/units', headers: { cookie: world.adminCookie },
      payload: { name: 'قطعة', slug: 'piece', symbol: 'قطعة' },
    });
    expect(unit.statusCode).toBe(201);
    unitId = unit.json().unit.id;

    const attribute = await h.app.inject({
      method: 'POST', url: '/api/admin/attributes', headers: { cookie: world.adminCookie },
      payload: { name: 'النسج', slug: 'weave', valueType: 'select', options: ['يدوي', 'آلي'], displayType: 'color', useInFilters: true, useInVariants: true, categoryIds: [categoryId], optionMetadata: { 'يدوي': { colorHex: '#AA2211' }, 'آلي': { colorHex: '#2255AA' } } },
    });
    expect(attribute.statusCode).toBe(201);
    expect(attribute.json().attribute).toMatchObject({ displayType: 'color', useInVariants: true, categoryIds: [categoryId], optionMetadata: { 'يدوي': { colorHex: '#AA2211' } } });
    attributeId = attribute.json().attribute.id;
    const originAttribute = await h.app.inject({ method: 'POST', url: '/api/admin/attributes', headers: { cookie: world.adminCookie }, payload: { name: 'المنشأ', slug: 'origin', valueType: 'select', options: ['محلي', 'مستورد'], useInFilters: true, useInVariants: true, categoryIds: [categoryId] } });
    expect(originAttribute.statusCode).toBe(201);
    originAttributeId = originAttribute.json().attribute.id;
    const optionImageUpload = multipartFile('file', 'texture.png', 'image/png', PNG_BYTES);
    const optionImageResponse = await h.app.inject({ method: 'POST', url: `/api/admin/attributes/${attributeId}/option-image?value=${encodeURIComponent('يدوي')}`, headers: { ...optionImageUpload.headers, cookie: world.adminCookie }, payload: optionImageUpload.payload });
    expect(optionImageResponse.statusCode).toBe(200);
    expect(optionImageResponse.json().imagePath).toMatch(/^uploads\/attributes\/[a-f0-9-]+\.png$/);
    const refreshedAttribute = await h.app.inject({ method: 'GET', url: '/api/admin/attributes', headers: { cookie: world.adminCookie } });
    expect(refreshedAttribute.json().attributes.find((item: { id: string }) => item.id === attributeId).optionMetadata['يدوي'].imagePath).toBe(optionImageResponse.json().imagePath);
    const scopedAttributes = await h.app.inject({ method: 'GET', url: `/api/attributes?category=admin-textiles` });
    expect(scopedAttributes.json().attributes.map((item: { id: string }) => item.id)).toContain(attributeId);
    const unscopedAttributes = await h.app.inject({ method: 'GET', url: '/api/attributes' });
    expect(unscopedAttributes.json().attributes.map((item: { id: string }) => item.id)).not.toContain(attributeId);
    const invalid = await h.app.inject({
      method: 'POST', url: '/api/admin/attributes', headers: { cookie: world.adminCookie },
      payload: { name: 'اختيار ناقص', slug: 'invalid-select', valueType: 'select', options: [] },
    });
    expect(invalid.statusCode).toBe(400);
  });

  it('creates simple and variable products, stores dynamic values, and safely updates price visibility', async () => {
    const variable = await h.app.inject({
      method: 'POST', url: '/api/admin/products', headers: { cookie: world.adminCookie },
      payload: {
        storeId, title: 'سجادة متغيرة', slug: 'admin-variable-rug', categoryId, brandId, unitId,
        productType: 'variable', showPrice: false, availabilityState: 'coming_soon', editorialStatus: 'published',
        variants: [
          { sku: 'VAR-RUG-1', color: 'أحمر', size: 'صغير', priceMinor: 1000, attributeValues: [{ attributeId, value: 'يدوي' }, { attributeId: originAttributeId, value: 'محلي' }] },
          { sku: 'VAR-RUG-2', color: 'أزرق', size: 'كبير', priceMinor: 2000, attributeValues: [{ attributeId, value: 'آلي' }, { attributeId: originAttributeId, value: 'مستورد' }] },
        ],
        attributeValues: [],
      },
    });
    expect(variable.statusCode).toBe(201);
    productId = variable.json().product.id;
    expect(variable.json().variants).toHaveLength(2);
    const detail = await h.app.inject({ method: 'GET', url: `/api/admin/products/${productId}`, headers: { cookie: world.adminCookie } });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().product.productType).toBe('variable');
    expect(detail.json().product.showPrice).toBe(false);
    expect(detail.json().product.attributeValues).toEqual([]);
    expect(detail.json().product.variants.flatMap((item: { attributeValues: Array<{ value: string }> }) => item.attributeValues.map((attribute) => attribute.value)).sort()).toEqual(['آلي', 'محلي', 'مستورد', 'يدوي']);
    const wrongCategory = await h.app.inject({ method: 'PATCH', url: `/api/admin/products/${productId}`, headers: { cookie: world.adminCookie }, payload: { categoryId: world.categoryId } });
    expect(wrongCategory.statusCode).toBe(400);
    expect(wrongCategory.json().error.code).toBe('ATTRIBUTE_CATEGORY_MISMATCH');
    const variantImage = multipartFile('file', 'variant-rug.png', 'image/png', PNG_BYTES);
    const variantImageResponse = await h.app.inject({ method: 'POST', url: `/api/admin/products/${productId}/images?variantId=${detail.json().product.variants[0].id}`, headers: { ...variantImage.headers, cookie: world.adminCookie }, payload: variantImage.payload });
    expect(variantImageResponse.statusCode).toBe(201);
    expect(variantImageResponse.json().image.variantId).toBe(detail.json().product.variants[0].id);
    const hiddenDetail = await h.app.inject({ method: 'GET', url: '/api/products/admin-variable-rug' });
    expect(hiddenDetail.statusCode).toBe(200);
    expect(hiddenDetail.json().product.showPrice).toBe(false);
    expect(hiddenDetail.json().variants[0].priceMinor).toBeNull();
    expect(hiddenDetail.json().variants.find((item: { id: string }) => item.id === detail.json().product.variants[0].id).attributeValues[0].value).toBeTruthy();
    expect(hiddenDetail.json().images.find((item: { variantId: string }) => item.variantId === detail.json().product.variants[0].id)).toBeTruthy();
    const usageSearch = await h.app.inject({ method: 'GET', url: `/api/products?q=${encodeURIComponent('يدوي')}` });
    expect(usageSearch.json().items.map((item: { slug: string }) => item.slug)).toContain('admin-variable-rug');
    const hiddenBrowse = await h.app.inject({ method: 'GET', url: '/api/products?brand=demo-brand' });
    const variableCard = hiddenBrowse.json().items.find((item: { slug: string }) => item.slug === 'admin-variable-rug');
    expect(variableCard).toMatchObject({ showPrice: false, priceMin: null, priceMax: null });
    expect(variableCard.colorOptions.map((item: { value: string }) => item.value)).toEqual(expect.arrayContaining(['أحمر', 'أزرق']));
    expect(variableCard.images.find((item: { path: string }) => item.path === variantImageResponse.json().image.path).colorValue).toBe(detail.json().product.variants[0].color);
    const matchingVariantFacet = await h.app.inject({ method: 'GET', url: `/api/products?color=${encodeURIComponent('أحمر')}&size=${encodeURIComponent('صغير')}` });
    expect(matchingVariantFacet.json().items.map((item: { slug: string }) => item.slug)).toContain('admin-variable-rug');
    const splitVariantFacet = await h.app.inject({ method: 'GET', url: `/api/products?color=${encodeURIComponent('أحمر')}&size=${encodeURIComponent('كبير')}` });
    expect(splitVariantFacet.json().items.map((item: { slug: string }) => item.slug)).not.toContain('admin-variable-rug');
    const attributeFilter = await h.app.inject({ method: 'GET', url: `/api/products?category=admin-textiles&attribute=${encodeURIComponent('weave:يدوي')}&attribute=${encodeURIComponent('weave:آلي')}` });
    expect(attributeFilter.json().items.map((item: { slug: string }) => item.slug)).toContain('admin-variable-rug');
    const sameVariantAttributeFilter = await h.app.inject({ method: 'GET', url: `/api/products?category=admin-textiles&attribute=${encodeURIComponent('weave:يدوي')}&attribute=${encodeURIComponent('origin:محلي')}` });
    expect(sameVariantAttributeFilter.json().items.map((item: { slug: string }) => item.slug)).toContain('admin-variable-rug');
    const splitVariantAttributeFilter = await h.app.inject({ method: 'GET', url: `/api/products?category=admin-textiles&attribute=${encodeURIComponent('weave:يدوي')}&attribute=${encodeURIComponent('origin:مستورد')}` });
    expect(splitVariantAttributeFilter.json().items.map((item: { slug: string }) => item.slug)).not.toContain('admin-variable-rug');

    const badValue = await h.app.inject({
      method: 'PATCH', url: `/api/admin/products/${productId}`, headers: { cookie: world.adminCookie },
      payload: { attributeValues: [{ attributeId, value: 'غير معتمد' }] },
    });
    expect(badValue.statusCode).toBe(400);
    expect(badValue.json().error.code).toBe('INVALID_ATTRIBUTE_VALUE');

    const variantUpdate = await h.app.inject({ method: 'PATCH', url: `/api/admin/products/${productId}`, headers: { cookie: world.adminCookie }, payload: { variants: detail.json().product.variants.map((item: { id: string; sku: string; color: string | null; size: string | null; priceMinor: number; attributeValues: Array<{ attributeId: string; value: string }> }, index: number) => ({ id: item.id, sku: item.sku, color: item.color, size: item.size, priceMinor: index === 0 ? 1250 : item.priceMinor, attributeValues: item.attributeValues })) } });
    expect(variantUpdate.statusCode).toBe(200);
    const updatedVariantDetail = await h.app.inject({ method: 'GET', url: `/api/admin/products/${productId}`, headers: { cookie: world.adminCookie } });
    expect(updatedVariantDetail.json().product.variants[0].id).toBe(detail.json().product.variants[0].id);
    expect(updatedVariantDetail.json().product.variants[0].priceMinor).toBe(1250);
    expect(updatedVariantDetail.json().product.variants[0].attributeValues[0].value).toBe(detail.json().product.variants[0].attributeValues[0].value);
    const afterVariantEdit = await h.app.inject({ method: 'GET', url: '/api/products/admin-variable-rug' });
    expect(afterVariantEdit.json().images.find((item: { variantId: string }) => item.variantId === detail.json().product.variants[0].id)).toBeTruthy();

    const list = await h.app.inject({
      method: 'GET', url: `/api/admin/products?q=${encodeURIComponent('سجادة')}&brand=${brandId}&editorialStatus=published`,
      headers: { cookie: world.adminCookie },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().total).toBe(1);
    expect(list.json().products[0].id).toBe(productId);

    const updated = await h.app.inject({ method: 'PATCH', url: `/api/admin/products/${productId}`, headers: { cookie: world.adminCookie }, payload: { showPrice: true, availabilityState: 'available' } });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().product.showPrice).toBe(true);
  });

  it('supports shared-price simple color and size choices with per-color managed galleries and real filters', async () => {
    const color = await h.app.inject({ method: 'POST', url: '/api/admin/attributes', headers: { cookie: world.adminCookie }, payload: { name: 'اللون', slug: 'color', valueType: 'select', options: ['أحمر', 'أزرق'], displayType: 'color', useInVariants: true, categoryIds: [categoryId], optionMetadata: { 'أحمر': { colorHex: '#D12B32' }, 'أزرق': { colorHex: '#2255AA' } } } });
    const size = await h.app.inject({ method: 'POST', url: '/api/admin/attributes', headers: { cookie: world.adminCookie }, payload: { name: 'المقاس', slug: 'size', valueType: 'select', options: ['S', 'M'], displayType: 'buttons', useInVariants: true, categoryIds: [categoryId] } });
    expect(color.statusCode).toBe(201); expect(size.statusCode).toBe(201);
    const simple = await h.app.inject({ method: 'POST', url: '/api/admin/products', headers: { cookie: world.adminCookie }, payload: { storeId, title: 'قميص لون ومقاس مشترك', slug: 'shared-option-shirt', productType: 'simple', categoryId, editorialStatus: 'published', variants: [{ sku: 'SHARED-SHIRT-1', priceMinor: 4900 }], attributeValues: [{ attributeId: color.json().attribute.id, value: 'أحمر' }, { attributeId: color.json().attribute.id, value: 'أزرق' }, { attributeId: size.json().attribute.id, value: 'S' }, { attributeId: size.json().attribute.id, value: 'M' }] } });
    expect(simple.statusCode).toBe(201);
    const facets = await h.app.inject({ method: 'GET', url: '/api/facets?category=admin-textiles' });
    expect(facets.statusCode).toBe(200);
    expect(facets.json().colors).toEqual(expect.arrayContaining(['أحمر', 'أزرق']));
    expect(facets.json().sizes).toEqual(expect.arrayContaining(['S', 'M']));
    expect(facets.json().attributes.weave).toEqual(expect.arrayContaining(['يدوي', 'آلي']));
    expect(facets.json().attributes.origin).toEqual(expect.arrayContaining(['محلي', 'مستورد']));
    expect(facets.json().attributes.color).toEqual(expect.arrayContaining(['أحمر', 'أزرق']));
    const image1 = multipartFile('file', 'red.png', 'image/png', PNG_BYTES);
    const redImage = await h.app.inject({ method: 'POST', url: `/api/admin/products/${simple.json().product.id}/images?colorValue=${encodeURIComponent('أحمر')}`, headers: { ...image1.headers, cookie: world.adminCookie }, payload: image1.payload });
    expect(redImage.statusCode).toBe(201); expect(redImage.json().image.colorValue).toBe('أحمر');
    const image2 = multipartFile('file', 'blue.png', 'image/png', PNG_BYTES);
    const blueImage = await h.app.inject({ method: 'POST', url: `/api/admin/products/${simple.json().product.id}/images?colorValue=${encodeURIComponent('أزرق')}`, headers: { ...image2.headers, cookie: world.adminCookie }, payload: image2.payload });
    expect(blueImage.statusCode).toBe(201); expect(blueImage.json().image.colorValue).toBe('أزرق');
    const publicDetail = await h.app.inject({ method: 'GET', url: '/api/products/shared-option-shirt' });
    expect(publicDetail.statusCode).toBe(200);
    expect(publicDetail.json().product.attributes.find((item: { slug: string }) => item.slug === 'color').values.sort()).toEqual(['أحمر', 'أزرق']);
    expect(publicDetail.json().images.map((item: { colorValue: string }) => item.colorValue)).toEqual(['أحمر', 'أزرق']);
    const result = await h.app.inject({ method: 'GET', url: `/api/products?color=${encodeURIComponent('أزرق')}&size=M` });
    expect(result.json().items.map((item: { slug: string }) => item.slug)).toContain('shared-option-shirt');
    expect(result.json().items.find((item: { slug: string }) => item.slug === 'shared-option-shirt')).toMatchObject({ showPrice: true, priceMin: 4900, priceMax: 4900 });
  });

  it('validates one-variant simple products, archives before deletion, and removes product images', async () => {
    const invalid = await h.app.inject({
      method: 'POST', url: '/api/admin/products', headers: { cookie: world.adminCookie },
      payload: { storeId, title: 'منتج بسيط خاطئ', productType: 'simple', variants: [{ sku: 'INVALID-SIMPLE-1', priceMinor: 100 }, { sku: 'INVALID-SIMPLE-2', priceMinor: 200 }] },
    });
    expect(invalid.statusCode).toBe(400);

    const created = await h.app.inject({
      method: 'POST', url: '/api/admin/products', headers: { cookie: world.adminCookie },
      payload: { storeId, title: 'منتج للحذف', slug: 'admin-delete-me', productType: 'simple', variants: [{ sku: 'DELETE-ME-1', priceMinor: 100 }] },
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().product.id;
    const image = multipartFile('file', 'product.png', 'image/png', PNG_BYTES);
    const uploaded = await h.app.inject({ method: 'POST', url: `/api/admin/products/${id}/images`, headers: { ...image.headers, cookie: world.adminCookie }, payload: image.payload });
    expect(uploaded.statusCode).toBe(201);
    const imagePath = uploaded.json().image.path as string;
    expect(fs.existsSync(resolveUploadPath(imagePath))).toBe(true);
    const imageId = uploaded.json().image.id as string;
    expect((await h.app.inject({ method: 'DELETE', url: `/api/admin/images/${imageId}`, headers: { cookie: world.adminCookie } })).statusCode).toBe(204);
    expect(fs.existsSync(resolveUploadPath(imagePath))).toBe(false);
    const replacement = multipartFile('file', 'product-replacement.png', 'image/png', PNG_BYTES);
    const replacementUpload = await h.app.inject({ method: 'POST', url: `/api/admin/products/${id}/images`, headers: { ...replacement.headers, cookie: world.adminCookie }, payload: replacement.payload });
    expect(replacementUpload.statusCode).toBe(201);
    const replacementPath = replacementUpload.json().image.path as string;
    expect(fs.existsSync(resolveUploadPath(replacementPath))).toBe(true);

    const blocked = await h.app.inject({ method: 'DELETE', url: `/api/admin/products/${id}`, headers: { cookie: world.adminCookie } });
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().error.code).toBe('ARCHIVE_FIRST');
    const archived = await h.app.inject({ method: 'PATCH', url: `/api/admin/products/${id}`, headers: { cookie: world.adminCookie }, payload: { editorialStatus: 'archived' } });
    expect(archived.statusCode).toBe(200);
    const deleted = await h.app.inject({ method: 'DELETE', url: `/api/admin/products/${id}`, headers: { cookie: world.adminCookie } });
    expect(deleted.statusCode).toBe(204);
    expect(fs.existsSync(resolveUploadPath(replacementPath))).toBe(false);
  });
});
