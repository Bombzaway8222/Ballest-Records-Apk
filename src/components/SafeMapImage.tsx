import { useEffect, useState } from 'react';
import { Map as MapIcon } from 'lucide-react';

interface SafeMapImageProps {
  src?: string | null;
  alt: string;
  className?: string;
}

export function SafeMapImage({ src, alt, className = '' }: SafeMapImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#141C2B] text-slate-500 border-b border-slate-800/80 ${className}`}
        aria-label={alt}
      >
        <MapIcon className="w-6 h-6 text-slate-600 mb-1" aria-hidden="true" />
        <span className="text-xs text-slate-500 px-3 text-center truncate max-w-full">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover bg-[#141C2B] ${className}`}
    />
  );
}
