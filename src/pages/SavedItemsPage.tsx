import { memo, useCallback, useMemo } from 'react';
import { Heart } from 'lucide-react';
import { ItemCard } from '../components/ItemCard';
import { t } from '../i18n';
import { Language, ListingItem, RouteView } from '../types';

interface SavedItemsPageProps {
  items: ListingItem[];
  savedIds: string[];
  onToggleSave: (id: string) => void;
  navigate: (next: RouteView) => void;
  lang: Language;
}

export const SavedItemsPage = memo(function SavedItemsPage({
  items,
  savedIds,
  onToggleSave,
  navigate,
  lang,
}: SavedItemsPageProps) {
  const dict = t(lang);

  const savedItems = useMemo(() => {
    const set = new Set(savedIds);
    return items.filter((item) => set.has(item.id));
  }, [items, savedIds]);

  const handleOpenItem = useCallback(
    (id: string) => navigate({ page: 'item', id }),
    [navigate]
  );

  return (
    <main className="flex-1 nr-container nr-safe-x py-5 sm:py-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-headline nr-page-title font-bold text-light-on-surface dark:text-dark-on-surface">
          {dict.savedItems}
        </h1>
        <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
          {savedItems.length} {savedItems.length === 1 ? dict.item : dict.items} saved
        </span>
      </div>

      {savedItems.length > 0 ? (
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 items-stretch">
          {savedItems.map((item, idx) => (
            <ItemCard
              key={item.id}
              item={item}
              isSaved={true}
              onToggleSave={onToggleSave}
              onOpenItem={handleOpenItem}
              lang={lang}
              showCheckedBadge={false}
              priority={idx < 4}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-6 sm:p-8 text-center flex flex-col items-center gap-3 max-w-md mx-auto my-6 nr-fade-up">
          <Heart className="w-10 h-10 text-brand-orange" />
          <h2 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface">
            {dict.savedEmptyTitle}
          </h2>
          <p className="text-[14px] leading-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {dict.savedEmptyDesc}
          </p>
          <button
            type="button"
            onClick={() => navigate({ page: 'home' })}
            className="min-h-[48px] px-6 rounded-[10px] bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-[15px] font-semibold inline-flex items-center cursor-pointer hover:opacity-95 nr-btn-press"
          >
            {dict.browseItems}
          </button>
        </div>
      )}
    </main>
  );
});
