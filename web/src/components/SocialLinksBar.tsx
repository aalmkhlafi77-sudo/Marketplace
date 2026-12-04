import { useCustomization, type SocialPlacement, type SocialPlatform } from '../contexts/CustomizationContext';

export function isSafeSocialHref(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return false;
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return false;
  if (trimmed.startsWith('mailto:')) {
    return /^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/i.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const SOCIAL_PLATFORM_LABELS: Record<SocialPlatform, string> = {
  whatsapp: 'واتساب',
  instagram: 'إنستغرام',
  x: 'إكس (تويتر)',
  facebook: 'فيسبوك',
  tiktok: 'تيك توك',
  snapchat: 'سناب شات',
  youtube: 'يوتيوب',
  linkedin: 'لينكدإن',
  email: 'البريد الإلكتروني',
};

function SocialGlyph({ platform }: { platform: SocialPlatform }) {
  switch (platform) {
    case 'whatsapp':
      return <path d="M12 3a9 9 0 0 0-7.7 13.7L3 21l4.5-1.2A9 9 0 1 0 12 3Zm-3.1 5.6c.2-.4.4-.4.7-.4h.6c.2 0 .4.1.5.4l.7 1.7c.1.3.1.5-.1.7l-.5.6c.7 1.3 1.7 2.3 3 3l.6-.5c.2-.2.4-.2.7-.1l1.7.7c.3.1.4.3.4.5v.6c0 .5-.4.9-.9 1-1.9.2-4.6-.9-6.6-2.9-2-2-3.1-4.7-2.9-6.6.1-.4.4-.7.9-.9Z" />;
    case 'instagram':
      return (
        <>
          <rect x="4" y="4" width="16" height="16" rx="4.5" />
          <circle cx="12" cy="12" r="3.6" />
          <circle cx="17" cy="7" r="1" />
        </>
      );
    case 'x':
      return <path d="M5 4l14 16M19 4L5 20" />;
    case 'facebook':
      return <path d="M14 4h-2a4 4 0 0 0-4 4v3H6v3h2v6h3v-6h2.7l.3-3H11V8a1 1 0 0 1 1-1h2V4Z" />;
    case 'tiktok':
      return <path d="M14 4v10a3.5 3.5 0 1 1-3.5-3.5M14 4c1 2.2 2.8 3.3 5 3.5" />;
    case 'snapchat':
      return <path d="M12 4a4.5 4.5 0 0 0-4.5 4.5c0 2-.5 3.4-2 4.2 1 .6 1.8.8 2.2 1.8.5 1.3 2.1 1.7 4.3 1.7s3.8-.4 4.3-1.7c.4-1 1.2-1.2 2.2-1.8-1.5-.8-2-2.2-2-4.2A4.5 4.5 0 0 0 12 4Z" />;
    case 'youtube':
      return (
        <>
          <rect x="3" y="6" width="18" height="12" rx="3.5" />
          <path d="M10 9.5l5 2.5-5 2.5z" />
        </>
      );
    case 'linkedin':
      return (
        <>
          <rect x="4" y="4" width="16" height="16" rx="3" />
          <path d="M8 11v5M8 8.2v.1M12 16v-3a2 2 0 0 1 4 0v3" />
        </>
      );
    case 'email':
      return (
        <>
          <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
          <path d="M4.5 7l7.5 6 7.5-6" />
        </>
      );
  }
}

export default function SocialLinksBar({
  placement,
  compact = false,
  className = '',
}: {
  placement: SocialPlacement;
  compact?: boolean;
  className?: string;
}) {
  const { customization } = useCustomization();
  const links = (customization?.socialLinks ?? [])
    .filter((item) => item.enabled && item.placements.includes(placement) && isSafeSocialHref(item.url))
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder);

  if (links.length === 0) return null;

  return (
    <nav className={`social-links-bar${compact ? ' is-compact' : ''}${className ? ` ${className}` : ''}`} aria-label="حسابات المنصة الرسمية">
      {links.map((item) => {
        const isMail = item.url.trim().startsWith('mailto:');
        return (
          <a
            key={item.id}
            href={item.url.trim()}
            target={isMail ? undefined : '_blank'}
            rel={isMail ? undefined : 'noopener noreferrer'}
            className="social-link-chip"
            aria-label={`${SOCIAL_PLATFORM_LABELS[item.platform] ?? item.platform}: ${item.label}`}
            title={item.label}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <SocialGlyph platform={item.platform} />
            </svg>
            {!compact && <span>{item.label}</span>}
          </a>
        );
      })}
    </nav>
  );
}
