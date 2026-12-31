import {
  KeyboardEvent,
  memo,
  MouseEvent,
  PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SafeImage } from './SafeImage';

interface PhotoCarouselProps {
  photos: string[];
  alt: string;
  category?: string;
  priority?: boolean;
  /** Controlled active slide index (used by ItemDetailPage to sync with thumbnails) */
  activeIndex?: number;
  onIndexChange?: (idx: number) => void;
  /** Optional click handler when a user taps a photo (without dragging/swiping) */
  onPhotoClick?: () => void;
  /** Visual density: compact cards vs full detail gallery */
  variant?: 'card' | 'detail';
  /** Inner image class override */
  imageClassName?: string;
  /** Optional padding inside each slide frame */
  slidePaddingClassName?: string;
}

export const PhotoCarousel = memo(function PhotoCarousel({
  photos,
  alt,
  category,
  priority = false,
  activeIndex,
  onIndexChange,
  onPhotoClick,
  variant = 'card',
  imageClassName = 'w-full h-full object-contain',
  slidePaddingClassName = '',
}: PhotoCarouselProps) {
  const isControlled = typeof activeIndex === 'number';
  const [internalIndex, setInternalIndex] = useState(0);
  const currentIndex = isControlled ? Math.min(activeIndex, Math.max(0, photos.length - 1)) : internalIndex;

  const trackRef = useRef<HTMLDivElement | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const isDraggingRef = useRef(false);
  const didDragRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragStartScrollRef = useRef(0);
  const isProgrammaticScrollRef = useRef(false);
  const programmaticTimerRef = useRef<number | null>(null);

  const setActive = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(photos.length - 1, nextIdx));
      if (!isControlled) {
        setInternalIndex(clamped);
      }
      onIndexChange?.(clamped);
    },
    [isControlled, onIndexChange, photos.length]
  );

  const scrollToSlide = useCallback(
    (targetIdx: number, behavior: ScrollBehavior = 'smooth') => {
      const track = trackRef.current;
      const clamped = Math.max(0, Math.min(photos.length - 1, targetIdx));
      setActive(clamped);
      if (!track) return;

      isProgrammaticScrollRef.current = true;
      if (programmaticTimerRef.current !== null) {
        window.clearTimeout(programmaticTimerRef.current);
      }
      track.scrollTo({ left: clamped * track.clientWidth, behavior });
      programmaticTimerRef.current = window.setTimeout(() => {
        isProgrammaticScrollRef.current = false;
        programmaticTimerRef.current = null;
      }, behavior === 'smooth' ? 380 : 60);
    },
    [photos.length, setActive]
  );

  // Sync horizontal scroll position when controlled activeIndex changes externally (e.g. clicking a thumbnail)
  useEffect(() => {
    if (!isControlled || photos.length <= 1) return;
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;

    const currentScrollIdx = Math.round(track.scrollLeft / track.clientWidth);
    if (currentScrollIdx !== currentIndex) {
      isProgrammaticScrollRef.current = true;
      if (programmaticTimerRef.current !== null) {
        window.clearTimeout(programmaticTimerRef.current);
      }
      track.scrollTo({ left: currentIndex * track.clientWidth, behavior: 'smooth' });
      programmaticTimerRef.current = window.setTimeout(() => {
        isProgrammaticScrollRef.current = false;
        programmaticTimerRef.current = null;
      }, 380);
    }
  }, [currentIndex, isControlled, photos.length]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
      }
      if (programmaticTimerRef.current !== null) {
        window.clearTimeout(programmaticTimerRef.current);
      }
    };
  }, []);

  const handleScroll = useCallback(() => {
    if (isProgrammaticScrollRef.current || isDraggingRef.current) return;
    if (scrollRafRef.current !== null) return;

    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const track = trackRef.current;
      if (!track || track.clientWidth === 0) return;
      const nextIdx = Math.max(
        0,
        Math.min(photos.length - 1, Math.round(track.scrollLeft / track.clientWidth))
      );
      if (nextIdx !== currentIndex) {
        setActive(nextIdx);
      }
    });
  }, [currentIndex, photos.length, setActive]);

  const handlePointerDown = useCallback((e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const track = trackRef.current;
    if (!track) return;

    isDraggingRef.current = true;
    didDragRef.current = false;
    dragStartXRef.current = e.clientX;
    dragStartScrollRef.current = track.scrollLeft;
    track.style.scrollSnapType = 'none';
    track.style.scrollBehavior = 'auto';
  }, []);

  const handlePointerMove = useCallback((e: PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current || e.pointerType !== 'mouse') return;
    const track = trackRef.current;
    if (!track) return;

    const deltaX = e.clientX - dragStartXRef.current;
    if (Math.abs(deltaX) > 6) {
      didDragRef.current = true;
    }
    track.scrollLeft = dragStartScrollRef.current - deltaX;
  }, []);

  const finishDrag = useCallback(() => {
    if (!isDraggingRef.current) return;
    const track = trackRef.current;
    isDraggingRef.current = false;
    if (!track) return;

    track.style.scrollSnapType = '';
    track.style.scrollBehavior = '';

    if (didDragRef.current && track.clientWidth > 0) {
      const nextIdx = Math.max(
        0,
        Math.min(photos.length - 1, Math.round(track.scrollLeft / track.clientWidth))
      );
      scrollToSlide(nextIdx, 'smooth');
      // Clear drag flag after the click event tick so accidental navigation is blocked
      window.setTimeout(() => {
        didDragRef.current = false;
      }, 40);
    }
  }, [photos.length, scrollToSlide]);

  const handleSlideClick = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      if (didDragRef.current) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      onPhotoClick?.();
    },
    [onPhotoClick]
  );

  const handlePrev = useCallback(
    (e: MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      const target = currentIndex === 0 ? photos.length - 1 : currentIndex - 1;
      scrollToSlide(target, 'smooth');
    },
    [currentIndex, photos.length, scrollToSlide]
  );

  const handleNext = useCallback(
    (e: MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      const target = currentIndex === photos.length - 1 ? 0 : currentIndex + 1;
      scrollToSlide(target, 'smooth');
    },
    [currentIndex, photos.length, scrollToSlide]
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (photos.length <= 1) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const target = currentIndex === 0 ? photos.length - 1 : currentIndex - 1;
        scrollToSlide(target, 'smooth');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const target = currentIndex === photos.length - 1 ? 0 : currentIndex + 1;
        scrollToSlide(target, 'smooth');
      }
    },
    [currentIndex, photos.length, scrollToSlide]
  );

  // Single-photo fast path
  if (photos.length <= 1) {
    const singleSrc = photos[0] || '';
    if (onPhotoClick) {
      return (
        <div
          role="button"
          tabIndex={0}
          onClick={onPhotoClick}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onPhotoClick();
            }
          }}
          className={`block w-full h-full cursor-pointer rounded-[8px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange ${slidePaddingClassName}`}
          aria-label={alt}
        >
          <SafeImage
            src={singleSrc}
            alt={alt}
            category={category}
            priority={priority}
            className={imageClassName}
          />
        </div>
      );
    }
    return (
      <div className={`w-full h-full flex items-center justify-center ${slidePaddingClassName}`}>
        <SafeImage
          src={singleSrc}
          alt={alt}
          category={category}
          priority={priority}
          className={imageClassName}
        />
      </div>
    );
  }

  const isDetail = variant === 'detail';
  const arrowSizeClass = isDetail
    ? 'w-9 h-9 sm:w-10 sm:h-10'
    : 'w-7 h-7 sm:w-8 sm:h-8';
  const iconSizeClass = isDetail ? 'w-5 h-5' : 'w-4 h-4';

  return (
    <div
      className="relative w-full h-full select-none group/carousel isolate overflow-hidden"
      onKeyDown={handleKeyDown}
      role="region"
      aria-roledescription="carousel"
      aria-label={`${alt} photo gallery`}
    >
      {/* Scrollable Snap Track (isolated at z-0 so photo z-index never covers controls) */}
      <div
        ref={trackRef}
        onScroll={handleScroll}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onPointerLeave={finishDrag}
        onClick={handleSlideClick}
        className={`relative z-0 w-full h-full flex overflow-x-auto overflow-y-hidden snap-x snap-mandatory overscroll-x-contain nr-no-scrollbar ${
          onPhotoClick ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        {photos.map((src, idx) => (
          <div
            key={`${src}-${idx}`}
            className={`w-full min-w-full h-full flex-none snap-center snap-always flex items-center justify-center overflow-hidden ${slidePaddingClassName}`}
            aria-label={`Photo ${idx + 1} of ${photos.length}`}
          >
            <SafeImage
              src={src}
              alt={`${alt} — photo ${idx + 1}`}
              category={category}
              priority={true}
              className={imageClassName}
            />
          </div>
        ))}
      </div>

      {/* Previous Photo Button */}
      <button
        type="button"
        onClick={handlePrev}
        aria-label={`Previous photo for ${alt}`}
        className={`absolute left-2 top-1/2 -translate-y-1/2 z-20 ${arrowSizeClass} rounded-full bg-dark-navy/75 hover:bg-dark-navy/95 text-pure-white inline-flex items-center justify-center backdrop-blur-[2px] shadow-md transition-opacity duration-150 cursor-pointer nr-btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange ${
          isDetail
            ? 'opacity-95'
            : 'opacity-90 sm:opacity-0 sm:group-hover/carousel:opacity-100 focus-visible:opacity-100'
        }`}
      >
        <ChevronLeft className={iconSizeClass} />
      </button>

      {/* Next Photo Button */}
      <button
        type="button"
        onClick={handleNext}
        aria-label={`Next photo for ${alt}`}
        className={`absolute right-2 top-1/2 -translate-y-1/2 z-20 ${arrowSizeClass} rounded-full bg-dark-navy/75 hover:bg-dark-navy/95 text-pure-white inline-flex items-center justify-center backdrop-blur-[2px] shadow-md transition-opacity duration-150 cursor-pointer nr-btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange ${
          isDetail
            ? 'opacity-95'
            : 'opacity-90 sm:opacity-0 sm:group-hover/carousel:opacity-100 focus-visible:opacity-100'
        }`}
      >
        <ChevronRight className={iconSizeClass} />
      </button>

      {/* Photo Counter Badge (Detail view or subtle badge on card) */}
      <span
        className={`pointer-events-none absolute z-20 rounded-full bg-dark-navy/75 text-pure-white font-semibold tabular-nums backdrop-blur-[2px] shadow-sm ${
          isDetail
            ? 'bottom-3 right-3 px-2.5 py-1 text-[12px]'
            : 'top-2 left-2 px-2 py-0.5 text-[11px]'
        }`}
      >
        {currentIndex + 1}/{photos.length}
      </span>

      {/* Pagination Dots */}
      <div
        className={`absolute left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 rounded-full bg-dark-navy/55 backdrop-blur-[2px] shadow-sm ${
          isDetail ? 'bottom-3 px-2.5 py-1.5' : 'bottom-2 px-2 py-1'
        }`}
        aria-label="Choose photo"
      >
        {photos.map((_, idx) => {
          const isActive = idx === currentIndex;
          return (
            <button
              key={idx}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                scrollToSlide(idx, 'smooth');
              }}
              aria-label={`Go to photo ${idx + 1}`}
              aria-current={isActive ? 'true' : undefined}
              className={`rounded-full transition-all duration-150 cursor-pointer ${
                isDetail ? 'h-2' : 'h-1.5'
              } ${
                isActive
                  ? isDetail
                    ? 'w-5 bg-brand-orange'
                    : 'w-4 bg-brand-orange'
                  : isDetail
                  ? 'w-2 bg-pure-white/80 hover:bg-pure-white'
                  : 'w-1.5 bg-pure-white/80 hover:bg-pure-white'
              }`}
            />
          );
        })}
      </div>
    </div>
  );
});
