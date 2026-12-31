import { memo, MouseEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Bike,
  Car,
  ImageOff,
  Laptop,
  Monitor,
  RefreshCw,
  Smartphone,
  Tablet,
  Tv,
} from 'lucide-react';

interface SafeImageProps {
  src: string;
  alt: string;
  category?: string;
  className?: string;
  priority?: boolean;
  /** Compact mode for small icons/thumbnails (e.g. category tiles, mobile sheets) */
  compact?: boolean;
  /** Allow automatic transient retries and a manual Retry button on failure */
  retryable?: boolean;
  /** Show the manual Retry button in error state (set false when rendered inside a <button>) */
  showRetryButton?: boolean;
}

const MAX_AUTO_RETRIES = 2;
const RETRY_DELAYS_MS = [450, 1200];

function FallbackIcon({ category, compact }: { category?: string; compact?: boolean }) {
  const c = (category || '').toLowerCase();
  const iconClass = compact ? 'w-5 h-5 text-brand-navy/45 dark:text-light-blue/55' : 'w-11 h-11 text-brand-navy/45 dark:text-light-blue/55';
  if (c.includes('phone')) return <Smartphone className={iconClass} />;
  if (c.includes('laptop')) return <Laptop className={iconClass} />;
  if (c.includes('desktop') || c.includes('pc')) return <Monitor className={iconClass} />;
  if (c.includes('tv')) return <Tv className={iconClass} />;
  if (c.includes('tablet')) return <Tablet className={iconClass} />;
  if (c.includes('car')) return <Car className={iconClass} />;
  if (c.includes('bike') || c.includes('scooter') || c.includes('cycle')) return <Bike className={iconClass} />;
  return <ImageOff className={iconClass} />;
}

/**
 * Normalizes URLs for safe cross-browser loading without touching blob:/data: URLs.
 * Adds a lightweight retry query parameter only on retry attempts to bypass a poisoned
 * transient error cache entry in Chromium/Brave/Safari/Firefox.
 */
function buildAttemptSrc(rawSrc: string, attempt: number): string {
  const trimmed = (rawSrc || '').trim();
  if (!trimmed) return '';
  if (attempt <= 0) return trimmed;
  if (/^(blob:|data:)/i.test(trimmed)) return trimmed;

  const sep = trimmed.includes('?') ? '&' : '?';
  return `${trimmed}${sep}_nr_retry=${attempt}`;
}

function getReferrerPolicy(src: string): 'no-referrer' | undefined {
  if (!src) return undefined;
  // Same-origin, blob:, data:, and Firebase Storage download URLs work best with default policy.
  if (!/^https?:\/\//i.test(src)) return undefined;
  try {
    const parsed = new URL(src);
    if (
      parsed.hostname === 'firebasestorage.googleapis.com' ||
      parsed.hostname.endsWith('.firebasestorage.app')
    ) {
      return undefined;
    }
    // External hosts (e.g. Google profile images) are safest with no-referrer.
    return 'no-referrer';
  } catch {
    return undefined;
  }
}

export const SafeImage = memo(function SafeImage({
  src,
  alt,
  category,
  className = 'w-full h-full object-contain',
  priority = false,
  compact = false,
  retryable = true,
  showRetryButton = true,
}: SafeImageProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const retryTimerRef = useRef<number | null>(null);

  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [manualRound, setManualRound] = useState(0);

  const cleanSrc = (src || '').trim();
  const isLocalBlobOrData = /^(blob:|data:)/i.test(cleanSrc);
  const effectiveSrc = buildAttemptSrc(cleanSrc, attempt + manualRound * 10);
  const referrerPolicy = getReferrerPolicy(cleanSrc);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  // Reset cleanly whenever the underlying source URL changes.
  useEffect(() => {
    clearRetryTimer();
    setAttempt(0);
    setManualRound(0);
    setStatus(cleanSrc ? 'loading' : 'error');
    return clearRetryTimer;
  }, [cleanSrc, clearRetryTimer]);

  // Synchronously handle already-cached / already-decoded images before paint.
  useLayoutEffect(() => {
    if (!effectiveSrc) {
      setStatus('error');
      return;
    }
    const img = imgRef.current;
    if (img && img.complete) {
      if (img.naturalWidth > 0) {
        setStatus('loaded');
      } else if (!retryable || isLocalBlobOrData || attempt >= MAX_AUTO_RETRIES) {
        setStatus('error');
      } else if (retryTimerRef.current === null) {
        const delay = RETRY_DELAYS_MS[attempt] ?? 1200;
        retryTimerRef.current = window.setTimeout(() => {
          retryTimerRef.current = null;
          setAttempt((prev) => prev + 1);
        }, delay);
      }
    }
  }, [effectiveSrc, retryable, isLocalBlobOrData, attempt]);

  // Safety net for browsers (Brave/Safari/Firefox) where cached images finish
  // before React attaches the load listener or after a client-side route change.
  useEffect(() => {
    if (!effectiveSrc || status === 'loaded') return;
    const img = imgRef.current;
    if (!img) return;

    if (img.complete && img.naturalWidth > 0) {
      setStatus('loaded');
      return;
    }

    let cancelled = false;
    if (typeof img.decode === 'function' && img.complete && img.naturalWidth > 0) {
      img
        .decode()
        .then(() => {
          if (!cancelled) setStatus('loaded');
        })
        .catch(() => {
          // Leave existing load/error handlers to decide
        });
    }

    return () => {
      cancelled = true;
    };
  }, [effectiveSrc, status]);

  const handleLoad = useCallback(() => {
    clearRetryTimer();
    setStatus('loaded');
  }, [clearRetryTimer]);

  const handleError = useCallback(() => {
    clearRetryTimer();
    if (retryable && !isLocalBlobOrData && attempt < MAX_AUTO_RETRIES) {
      const delay = RETRY_DELAYS_MS[attempt] ?? 1200;
      setStatus('loading');
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = null;
        setAttempt((prev) => prev + 1);
      }, delay);
      return;
    }
    setStatus('error');
  }, [attempt, clearRetryTimer, isLocalBlobOrData, retryable]);

  const handleManualRetry = useCallback(
    (e: MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      clearRetryTimer();
      setAttempt(0);
      setManualRound((prev) => prev + 1);
      setStatus('loading');
    },
    [clearRetryTimer]
  );

  if (!cleanSrc || status === 'error') {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`w-full h-full flex flex-col items-center justify-center bg-light-surface-container-low dark:bg-dark-surface-container rounded-[8px] text-center ${
          compact ? 'gap-1 p-1' : 'gap-2 p-3'
        }`}
      >
        <FallbackIcon category={category} compact={compact} />
        {!compact && (
          <span className="text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2 break-words">
            {alt}
          </span>
        )}
        {retryable && showRetryButton && Boolean(cleanSrc) && !isLocalBlobOrData && (
          <button
            type="button"
            onClick={handleManualRetry}
            aria-label={`Retry loading image for ${alt}`}
            className={`inline-flex items-center justify-center gap-1 rounded-[8px] bg-brand-navy text-pure-white font-semibold hover:opacity-90 nr-btn-press cursor-pointer ${
              compact ? 'p-1 text-[10px]' : 'px-2.5 py-1 text-[11px]'
            }`}
          >
            <RefreshCw className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
            {!compact && <span>Retry</span>}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
      {status === 'loading' && (
        <div
          aria-hidden="true"
          className="absolute inset-0 z-0 rounded-[8px] bg-light-surface-container-low dark:bg-dark-surface-container nr-skeleton"
        />
      )}
      <img
        ref={imgRef}
        key={effectiveSrc}
        src={effectiveSrc}
        alt={alt}
        draggable={false}
        referrerPolicy={referrerPolicy}
        decoding={priority ? 'sync' : 'auto'}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        onLoad={handleLoad}
        onError={handleError}
        className={`${className} relative z-[1]`}
      />
    </div>
  );
});
