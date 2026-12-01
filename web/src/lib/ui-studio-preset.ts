import type { CustomizationDocument, CustomizationSection } from '../contexts/CustomizationContext';

/**
 * Presentation-only preset based on INT-02, extended for UI Studio UI-04 carousels.
 * Never imports preview data, media, category IDs or business identity.
 * Pure transformation: the caller controls draft saving and publication.
 */
export function applyUiStudioPreset<T extends CustomizationDocument>(current: T): T {
  const sections: CustomizationSection[] = current.sections.map((section) => {
    if (section.type === 'hero') return {
      ...section, width: 'full', customWidth: 1320, heroMode: 'carousel', fullScreen: true,
      intervalSeconds: 7, heightDesktop: 760, heightTablet: 600, heightMobile: 520,
      focalX: 50, focalY: 45, overlayOpacity: 44, textTone: 'light',
      titleSize: 56, contentAlign: 'start', cornerRadius: '0px', gradient: true,
    };
    if (section.type === 'announcement-ticker') return { ...section, width: 'full', customWidth: 1320, speedSeconds: '20', pauseOnHover: true };
    if (section.type === 'category-carousel') return { ...section, width: 'wide', customWidth: 1320, limit: 8, itemsPerView: '5', gap: '20', intervalSeconds: 8, autoplay: true };
    if (section.type === 'banner-carousel') return { ...section, width: 'wide', customWidth: 1320, itemsPerView: '1', gap: '16', intervalSeconds: 7, autoplay: true };
    if (section.type === 'product-carousel') return { ...section, width: 'wide', customWidth: 1320, limit: 10, itemsPerView: '5', gap: '16', intervalSeconds: 8, autoplay: false };
    if (section.type === 'partner-carousel') return { ...section, width: 'wide', customWidth: 1320, limit: 8, itemsPerView: '4', gap: '16', intervalSeconds: 10, autoplay: false };
    return { ...section };
  });
  // Move only the first active hero and ticker; retain all other sections,
  // IDs, enabled flags, content, links and relative order.
  const hero = sections.find((section) => section.enabled && section.type === 'hero');
  const ticker = sections.find((section) => section.enabled && section.type === 'announcement-ticker');
  const lead = hero ? (ticker ? [ticker, hero] : [hero]) : [];
  const ordered = [...lead, ...sections.filter((section) => !lead.includes(section))];
  return {
    ...current,
    tokens: {
      ...current.tokens, brand: '#1b4d3e', brandDark: '#103328', accent: '#b87d4b',
      surface: '#ffffff', surfaceSoft: '#f4f2ed', ink: '#1c241f', muted: '#5e6b63',
      radius: '16px', spacing: '16px', contentWidth: '1320px', font: 'noto-sans-arabic',
    },
    brandIdentity: {
      ...current.brandIdentity, headerBackground: '#0f241d', headerScrolledBackground: '#ffffff',
      headerOpacity: 90, headerScrolledOpacity: 97, headerForeground: 'light',
      headerScrolledForeground: 'dark', headerPosition: 'sticky', headerAppearance: 'transparent',
      headerBlur: 16, logoHeight: 42, headerZIndex: '50', footerBackground: '#103328', footerForeground: 'light',
    },
    sections: ordered,
  };
}
