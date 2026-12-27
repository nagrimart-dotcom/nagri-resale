import { memo, useMemo } from 'react';
import { ArrowLeft, ChevronRight, Store } from 'lucide-react';
import { SafeImage } from '../components/SafeImage';
import { formatINR } from '../data/seed';
import { t } from '../i18n';
import { Language, ListingItem, PartnerShop, RouteView } from '../types';

interface PartnerShopsPageProps {
  shops: PartnerShop[];
  items: ListingItem[];
  activeShopId?: string;
  navigate: (next: RouteView) => void;
  lang: Language;
}

export const PartnerShopsPage = memo(function PartnerShopsPage({
  shops,
  items,
  activeShopId,
  navigate,
  lang,
}: PartnerShopsPageProps) {
  const dict = t(lang);
  const activeShop = useMemo(
    () => (activeShopId ? shops.find((s) => s.id === activeShopId) : undefined),
    [shops, activeShopId]
  );

  const activeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.sold) counts[it.shopId] = (counts[it.shopId] || 0) + 1;
    }
    return counts;
  }, [items]);

  if (activeShop) {
    const shopItems = items.filter((i) => i.shopId === activeShop.id);
    return (
      <main className="flex-1 nr-container nr-safe-x py-5 sm:py-6 flex flex-col gap-4 sm:gap-5">
        <button
          type="button"
          onClick={() => navigate({ page: 'shops' })}
          className="self-start min-h-[44px] px-4 rounded-full bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant inline-flex items-center gap-1.5 text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer nr-btn-press"
        >
          <ArrowLeft className="w-[18px] h-[18px]" />
          <span>{dict.allPartnerShops}</span>
        </button>

        <div className="rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-5 sm:p-6 flex flex-col gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-brand-navy text-pure-white inline-flex items-center justify-center shrink-0">
              <Store className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface break-words">
                {activeShop.name}
              </h1>
              <p className="text-[13px] sm:text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
                {activeShop.area}
              </p>
            </div>
          </div>
          <p className="text-[15px] sm:text-[16px] text-light-on-surface dark:text-dark-on-surface pt-1 break-words">
            Sells: {activeShop.sells}
          </p>
          <p className="text-[12px] font-semibold text-light-primary dark:text-dark-primary">
            {dict.shopInquiryNote}
          </p>
        </div>

        <h2 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface">
          {dict.itemsAtShop}
        </h2>

        {shopItems.length > 0 ? (
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 items-stretch">
            {shopItems.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate({ page: 'item', id: item.id })}
                className="rounded-[16px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden shadow-sm nr-card-interactive flex flex-col h-full text-left cursor-pointer min-w-0"
              >
                <div className="relative bg-pure-white p-3 aspect-[4/3] w-full flex items-center justify-center shrink-0 overflow-hidden">
                  <SafeImage
                    src={item.photo}
                    alt={item.name}
                    category={item.category}
                    priority={idx < 4}
                  />
                  {item.sold && (
                    <span className="absolute inset-x-0 bottom-0 bg-light-outline text-pure-white text-center py-1 text-[12px] font-semibold">
                      {dict.sold}
                    </span>
                  )}
                </div>
                <div className="p-3.5 sm:p-4 flex flex-col gap-1.5 flex-1 justify-between w-full min-w-0">
                  <div className="flex items-start justify-between gap-2 w-full min-w-0">
                    <h3 className="font-title text-[15px] sm:text-[16px] leading-[21px] sm:leading-[22px] font-semibold text-light-on-surface dark:text-dark-on-surface line-clamp-2 break-words min-w-0">
                      {item.name}
                    </h3>
                    <span className="shrink-0 px-2 py-0.5 sm:py-1 rounded-[6px] bg-brand-orange text-on-brand-orange text-[12px] sm:text-[13px] font-semibold tabular-nums whitespace-nowrap">
                      {formatINR(item.price)}
                    </span>
                  </div>
                  <p className="text-[13px] sm:text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
                    {item.brand} • {item.year} • {item.condition}
                  </p>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="rounded-[16px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-6 text-center text-light-on-surface-variant dark:text-dark-on-surface-variant">
            No items listed at this shop right now.
          </div>
        )}
      </main>
    );
  }

  return (
    <main className="flex-1 nr-container nr-safe-x py-5 sm:py-6 flex flex-col gap-4 sm:gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="font-headline nr-page-title font-bold text-light-on-surface dark:text-dark-on-surface">
          {dict.partnerShopsTitle}
        </h1>
        <p className="text-[14px] sm:text-[16px] leading-[22px] sm:leading-[24px] text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-3xl">
          {dict.partnerShopsSub}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
        {shops.map((shop) => {
          const count = activeCounts[shop.id] || 0;
          return (
            <button
              key={shop.id}
              type="button"
              onClick={() => navigate({ page: 'shops', shopId: shop.id })}
              className="text-left rounded-[16px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-5 sm:p-6 flex items-center justify-between gap-4 nr-card-interactive cursor-pointer min-w-0"
            >
              <div className="flex flex-col gap-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-headline text-[17px] sm:text-[18px] font-bold text-light-on-surface dark:text-dark-on-surface break-words">
                    {shop.name}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-primary-container dark:text-dark-on-primary-container text-[12px] font-semibold tabular-nums whitespace-nowrap">
                    {count} {count === 1 ? dict.item : dict.items}
                  </span>
                </div>
                <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
                  {shop.area}
                </p>
                <p className="text-[13px] font-semibold text-light-primary dark:text-dark-primary break-words">
                  {shop.sells}
                </p>
              </div>
              <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6 text-brand-orange shrink-0" />
            </button>
          );
        })}
      </div>
    </main>
  );
});
