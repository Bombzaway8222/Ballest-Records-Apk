import { useEffect, useState } from 'react';
import { steamIdToHue } from '../utils/format';

interface MarbleAvatarProps {
  steamId: string;
  persona: string;
  avatar?: string | null;
  size?: number;
}

export function MarbleAvatar({ steamId, persona, avatar, size = 28 }: MarbleAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const hue = steamIdToHue(steamId || persona);
  const gradId = `marble-${hue}-${size}`;

  useEffect(() => {
    setImgFailed(false);
  }, [avatar]);

  if (avatar && !imgFailed) {
    return (
      <img
        src={avatar}
        alt={`${persona} avatar`}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        style={{ width: size, height: size }}
        className="rounded-full object-cover shrink-0 border border-slate-700/80 bg-slate-900"
      />
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <radialGradient id={gradId} cx="34%" cy="28%" r="76%">
          <stop offset="0%" stopColor={`hsl(${hue} 92% 88%)`} />
          <stop offset="38%" stopColor={`hsl(${hue} 78% 58%)`} />
          <stop offset="100%" stopColor={`hsl(${hue} 60% 24%)`} />
        </radialGradient>
      </defs>
      <circle cx="20" cy="20" r="18" fill={`url(#${gradId})`} stroke={`hsl(${hue} 60% 18%)`} strokeWidth="1.5" />
      <ellipse
        cx="13.5"
        cy="12"
        rx="5"
        ry="3"
        fill="#ffffff"
        fillOpacity="0.55"
        transform="rotate(-28 13.5 12)"
      />
    </svg>
  );
}
