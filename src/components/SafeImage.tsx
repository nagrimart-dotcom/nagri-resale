import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bike, Car, Laptop, Monitor, Smartphone, Tablet, Tv } from 'lucide-react';

interface SafeImageProps {
  src: string;
  alt: string;
  category?: string;
  className?: string;
  priority?: boolean;
}

function FallbackIcon({ category }: { category?: string }) {
  const c = (category || '').toLowerCase();
  const iconClass = 'w-11 h-11 text-brand-navy/40';
  if (c.includes('phone')) return <Smartphone className={iconClass} />;
  if (c.includes('laptop')) return <Laptop className={iconClass} />;
  if (c.includes('desktop') || c.includes('pc')) return <Monitor className={iconClass} />;
  if (c.includes('tv')) return <Tv className={iconClass} />;
  if (c.includes('tablet')) return <Tablet className={iconClass} />;
  if (c.includes('car')) return <Car className={iconClass} />;
  return <Bike className={iconClass} />;
}

export const SafeImage = memo(function SafeImage({
  src,
  alt,
  category,
  className = 'w-full h-full object-contain',
  priority = false,
}: SafeImageProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useLayoutEffect(() => {
    const img = imgRef.current;
    if (img && img.complete) {
      if (img.naturalWidth > 0) {
        setLoaded(true);
        setFailed(false);
      } else {
        setFailed(true);
      }
      return;
    }
    setLoaded(false);
    setFailed(false);
  }, [src]);

  // Safety net: handle browsers where cached image finishes before React attaches listeners
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0 && !loaded) {
      setLoaded(true);
      setFailed(false);
    }
  }, [src, loaded]);

  if (!src || failed) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-light-surface-container-low rounded-[8px] p-4 text-center">
        <FallbackIcon category={category} />
        <span className="text-xs font-semibold text-light-on-surface-variant line-clamp-2 break-words">
          {alt}
        </span>
      </div>
    );
  }

  const isExternal = /^https?:\/\//i.test(src);

  return (
    <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
      {!loaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-[8px] bg-light-surface-container-low nr-skeleton"
        />
      )}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        draggable={false}
        referrerPolicy={isExternal ? 'no-referrer' : undefined}
        decoding={priority ? 'sync' : 'auto'}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        onLoad={() => {
          setLoaded(true);
          setFailed(false);
        }}
        onError={() => setFailed(true)}
        className={`${className} relative z-[1]`}
      />
    </div>
  );
});
