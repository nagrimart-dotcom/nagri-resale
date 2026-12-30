import { memo, useMemo } from 'react';
import { BadgeCheck, Heart } from 'lucide-react';
import { formatINR } from '../data/seed';
import { t } from '../i18n';
import { Language, ListingItem } from '../types';
import { PhotoCarousel } from './PhotoCarousel';

interface ItemCardProps {
  item: ListingItem;
  isSaved: boolean;
  onToggleSave: (id: string) => void;
  onOpenItem: (id: string) => void;
  lang: Language;
  showCheckedBadge?: boolean;
  priority?: boolean;
}

export const ItemCard = memo(function ItemCard({
  item,
  isSaved,
  onToggleSave,
  onOpenItem,
  lang,
  showCheckedBadge = true,
  priority = false,
}: ItemCardProps) {
  const dict = t(lang);

  const photos = useMemo(() => {
    if (item.photos && item.photos.length > 0) {
      return item.photos.filter(Boolean);
    }
    return item.photo ? [item.photo] : [];
  }, [item.photo, item.photos]);

  return (
    <article className="group relative rounded-[16px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden shadow-sm nr-card-interactive flex flex-col h-full min-w-0">
      <div className="relative bg-pure-white aspect-[4/3] w-full flex items-center justify-center shrink-0 overflow-hidden">
        <PhotoCarousel
          photos={photos}
          alt={item.name}
          category={item.category}
          priority={priority}
          onPhotoClick={() => onOpenItem(item.id)}
          variant="card"
          slidePaddingClassName="p-3"
        />

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSave(item.id);
          }}
          aria-label={isSaved ? `Remove ${item.name} from saved` : `Save ${item.name}`}
          aria-pressed={isSaved}
          className="absolute top-2 right-2 z-30 w-11 h-11 sm:w-10 sm:h-10 rounded-full bg-light-surface-container-low/95 border border-light-outline-variant inline-flex items-center justify-center nr-btn-press cursor-pointer hover:bg-light-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
        >
          <Heart
            className={`w-5 h-5 transition-colors duration-150 ${
              isSaved ? 'text-brand-orange fill-brand-orange' : 'text-light-on-surface-variant'
            }`}
          />
        </button>

        {item.sold && (
          <span className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-light-outline text-pure-white text-center py-1 text-[12px] font-semibold tracking-wide">
            {dict.sold}
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={() => onOpenItem(item.id)}
        className="p-3.5 sm:p-4 flex flex-col gap-2 flex-1 justify-between text-left cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-orange"
      >
        <div className="flex flex-col gap-1.5 w-full min-w-0">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <h3 className="font-title text-[15px] sm:text-[16px] leading-[21px] sm:leading-[22px] font-semibold text-light-on-surface dark:text-dark-on-surface line-clamp-2 break-words min-w-0">
              {item.name}
            </h3>
            <span className="shrink-0 px-2 py-0.5 sm:py-1 rounded-[6px] bg-brand-orange text-on-brand-orange text-[12px] sm:text-[13px] leading-[18px] font-semibold tabular-nums whitespace-nowrap">
              {formatINR(item.price)}
            </span>
          </div>

          {((showCheckedBadge && item.checked) || item.condition === 'Second Hand') && (
            <div className="flex flex-wrap items-center gap-1.5">
              {showCheckedBadge && item.checked && (
                <span className="inline-flex self-start items-center gap-1 px-2 py-0.5 rounded-full bg-success-container text-on-success-container text-[11px] sm:text-[12px] font-semibold">
                  <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                  <span className="whitespace-nowrap">{dict.checkedByUs}</span>
                </span>
              )}
              {item.condition === 'Second Hand' && (
                <span className="inline-flex self-start items-center px-2 py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant text-[11px] sm:text-[12px] font-semibold">
                  {item.condition}
                </span>
              )}
            </div>
          )}

          <p className="text-[13px] sm:text-[14px] leading-[19px] sm:leading-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
            {item.brand} • {item.year} • {item.condition}
          </p>

          {item.market === 'electronics' &&
            item.category === 'Phone' &&
            (item.specs?.storageRam || (item.specs?.battery && item.specs.battery !== 'N/A')) && (
              <p className="text-[12px] sm:text-[13px] leading-[18px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums break-words">
                {[
                  item.specs?.storageRam,
                  item.specs?.battery && item.specs.battery !== 'N/A'
                    ? `BH ${item.specs.battery}`
                    : undefined,
                ]
                  .filter(Boolean)
                  .join(' • ')}
              </p>
            )}
        </div>
      </button>
    </article>
  );
});
