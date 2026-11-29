export interface ScheduledSection {
  type: string;
  startsAt?: string | null;
  endsAt?: string | null;
}

/** Campaign windows use ISO timestamps; start is inclusive and end is exclusive. */
export function isSectionActive(section: ScheduledSection, now: number = Date.now()): boolean {
  if (section.type !== 'promo-banner') return true;
  if (section.startsAt && Date.parse(section.startsAt) > now) return false;
  if (section.endsAt && Date.parse(section.endsAt) <= now) return false;
  return true;
}

export function toLocalDateTimeInput(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function fromLocalDateTimeInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
