import type { PlatformContactChannel } from '../../../src/modules/customization/platform-contact';

export function platformContactHref(channel: PlatformContactChannel): string {
  if (channel.type === 'email') return `mailto:${channel.value}`;
  const compact = channel.value.replace(/[\s().-]/g, '').replace(/^00/, '+');
  return channel.type === 'phone' ? `tel:${compact}` : `https://wa.me/${compact.replace(/^\+/, '')}`;
}
