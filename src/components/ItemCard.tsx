import { memo, useMemo } from 'react';
import { BadgeCheck, Heart, Loader2, Trash2 } from 'lucide-react';
import { formatINR } from '../data/seed';
import { t } from '../i18n';
import { Language, ListingItem } from '../types';
import { useAuth } from './AuthContext';
import { PhotoCarousel } from './PhotoCarousel';
import { useProducts } from './ProductsContext';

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
  const { user, isAdmin, adminChecking } = useAuth();
  const { toggleSold, requestDeleteProduct, pendingToggleIds } = useProducts();

  const canManage = Boolean(user && isAdmin && !adminChecking);
  const isToggling = pendingToggleIds.has(item.id);

  const photos = useMemo(() => {
    if (item.photos && item.photos.length > 0) {
      return item.photos.filter(Boolean);
    }
    return item.photo ? [item.photo] : [];
  }, [item.photo, item.photos]);

  return (
    <article className="group relative rounded-[16px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden shadow-sm nr-card-interactive flex flex-col h-full min-w-0">
      <div className="relative bg-pure-white aspect-[4/3] w-full flex items-center justify-center shrink-0 overflow-hidden">
        <div className={`w-full h-full ${item.sold ? 'opacity-70 grayscale-[35%]' : ''}`}>
          <PhotoCarousel
            photos={photos}
            alt={item.name}
            category={item.category}
            priority={priority}
            onPhotoClick={() => onOpenItem(item.id)}
            variant="card"
            slidePaddingClassName="p-3"
          />
        </div>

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
          <span
            aria-label="Sold"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-dark-navy/90 text-pure-white text-center py-1.5 text-[12px] font-bold uppercase tracking-widest"
          >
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

      {canManage && (
        <div className="px-3 pb-3 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/70 dark:bg-dark-surface-container/60 flex items-center gap-1.5">
          <button
            type="button"
            disabled={isToggling}
            onClick={(e) => {
              e.stopPropagation();
              void toggleSold(item);
            }}
            className={`flex-1 min-h-[38px] px-2.5 rounded-[8px] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 nr-btn-press whitespace-nowrap ${
              item.sold
                ? 'bg-success-container text-on-success-container hover:opacity-90'
                : 'bg-brand-navy text-pure-white hover:opacity-90'
            }`}
          >
            {isToggling && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
            <span>{item.sold ? 'Mark Available' : 'Mark SOLD'}</span>
          </button>
          <button
            type="button"
            disabled={isToggling}
            onClick={(e) => {
              e.stopPropagation();
              requestDeleteProduct(item);
            }}
            aria-label={`Delete ${item.name}`}
            title="Delete Product"
            className="w-[38px] h-[38px] rounded-[8px] bg-light-error-container text-light-on-error-container inline-flex items-center justify-center shrink-0 cursor-pointer hover:opacity-90 disabled:opacity-50 nr-btn-press"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      )}
    </article>
  );
});
