import { describe, expect, it } from 'vitest';
import { fromLocalDateTimeInput, isSectionActive, toLocalDateTimeInput } from '../../web/src/lib/customization';

const start = '2027-01-10T12:00:00.000Z';
const end = '2027-01-11T12:00:00.000Z';

describe('scheduled storefront campaigns', () => {
  it('uses inclusive start and exclusive end boundaries', () => {
    const campaign = { type: 'promo-banner', startsAt: start, endsAt: end };
    expect(isSectionActive(campaign, Date.parse(start) - 1)).toBe(false);
    expect(isSectionActive(campaign, Date.parse(start))).toBe(true);
    expect(isSectionActive(campaign, Date.parse(end) - 1)).toBe(true);
    expect(isSectionActive(campaign, Date.parse(end))).toBe(false);
  });

  it('leaves unscheduled campaigns open and does not filter other section types', () => {
    expect(isSectionActive({ type: 'promo-banner' }, Date.parse(start))).toBe(true);
    expect(isSectionActive({ type: 'promo-banner', startsAt: start }, Date.parse(start) - 1)).toBe(false);
    expect(isSectionActive({ type: 'hero', startsAt: start, endsAt: end }, 0)).toBe(true);
  });

  it('round-trips browser-local inputs as canonical UTC timestamps', () => {
    const local = toLocalDateTimeInput(start);
    expect(fromLocalDateTimeInput(local)).toBe(start);
    expect(toLocalDateTimeInput(null)).toBe('');
    expect(fromLocalDateTimeInput('')).toBeNull();
  });
});
