# Responsive brand/schedule layout smoke

Captured with Chromium against the Vite preview at 360, 390, 768, 1024, 1440 and 1920 CSS pixels. Each width has full-page captures for `/admin/customization` and `/`.

The browser script intercepted only API requests: it supplied an admin identity for reaching the protected editor and empty catalog/category responses. This is **layout evidence only**—no actual authentication, database persistence, upload, save/publish, or Hostinger behavior was exercised. The storefront intentionally shows its genuine empty-catalog/empty-category UI state; no sample products were fabricated.

At each width, `document.documentElement.scrollWidth` and `document.body.scrollWidth` equaled the viewport width for both pages (no horizontal overflow):

| CSS width | Admin document/body width | Storefront document/body width |
|---:|---:|---:|
| 360 | 360 / 360 | 360 / 360 |
| 390 | 390 / 390 | 390 / 390 |
| 768 | 768 / 768 | 768 / 768 |
| 1024 | 1024 / 1024 | 1024 / 1024 |
| 1440 | 1440 / 1440 | 1440 / 1440 |
| 1920 | 1920 / 1920 | 1920 / 1920 |

The full API-backed browser acceptance pass remains outstanding. Captures: `admin-<width>.png` and `home-<width>.png`.
