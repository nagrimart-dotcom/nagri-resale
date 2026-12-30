import { FormEvent, memo, useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Heart, MessageCircle, Store } from 'lucide-react';
import { PhotoCarousel } from '../components/PhotoCarousel';
import { SafeImage } from '../components/SafeImage';
import { buildWhatsAppUrl, formatINR } from '../data/seed';
import { t } from '../i18n';
import { Language, ListingItem, PartnerShop, RouteView } from '../types';

interface ItemDetailPageProps {
  item: ListingItem;
  shop?: PartnerShop;
  isSaved: boolean;
  onToggleSave: (id: string) => void;
  navigate: (next: RouteView) => void;
  lang: Language;
}

export const ItemDetailPage = memo(function ItemDetailPage({
  item,
  shop,
  isSaved,
  onToggleSave,
  navigate,
  lang,
}: ItemDetailPageProps) {
  const [offerValue, setOfferValue] = useState('');
  const [preparedOffer, setPreparedOffer] = useState<{ amount: number; url: string } | null>(null);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const dict = t(lang);

  const gallery = useMemo(() => {
    if (item.photos && item.photos.length > 0) {
      return item.photos.filter(Boolean);
    }
    return item.photo ? [item.photo] : [];
  }, [item.photo, item.photos]);

  useEffect(() => {
    setActiveImageIdx(0);
  }, [item.id]);

  const rows = useMemo<Array<[string, string | number]>>(() => {
    const specs = item.specs || {};
    const list: Array<[string, string | number]> = [
      ['Brand', item.brand],
      ['Year', item.year],
      ['Condition', item.condition],
      ['Known Problems', item.problems || 'None'],
      ['Why Selling', item.reason || 'Upgrading'],
    ];

    if (item.market === 'electronics') {
      list.push(
        ['Model', specs.model || item.name],
        ['Storage / RAM', specs.storageRam || 'Standard'],
        ['Battery Health', specs.battery || 'Tested'],
        ['Warranty', specs.warranty || 'No'],
        ['Box & Bill', specs.boxBill || 'Available']
      );
    } else {
      list.push(
        ['KM Driven', specs.km || 'Verified'],
        ['Owners', specs.owners || '1st Owner'],
        ['Fuel', specs.fuel || 'Petrol'],
        ['RC & Insurance', specs.rcInsurance || 'Valid RC']
      );
    }
    return list;
  }, [item]);

  const chatUrl = useMemo(
    () =>
      buildWhatsAppUrl(
        `Hi Nagri Resale, I am interested in ${item.name} (${formatINR(item.price)}) from ${
          item.shopName
        }. Please arrange a meeting.`
      ),
    [item.name, item.price, item.shopName]
  );

  const handleOfferSubmit = (e: FormEvent) => {
    e.preventDefault();
    const numericOffer = Number(offerValue.trim());
    if (!numericOffer || numericOffer < 100) return;
    const msg = `Hi Nagri Resale, my offer for ${item.name} (listed at ${formatINR(
      item.price
    )} from ${item.shopName}) is ${formatINR(numericOffer)}.`;
    setPreparedOffer({ amount: numericOffer, url: buildWhatsAppUrl(msg) });
  };

  return (
    <main className="flex-1 nr-container nr-safe-x py-5 sm:py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
        {/* Left Column: Sticky Photo Panel */}
        <div className="lg:col-span-6 lg:sticky lg:top-16 flex flex-col gap-3 min-w-0">
          <div className="rounded-[20px] bg-pure-white border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center aspect-[4/3] sm:h-[380px] lg:h-[420px] max-h-[460px] relative overflow-hidden">
            <PhotoCarousel
              key={item.id}
              photos={gallery}
              alt={item.name}
              category={item.category}
              priority={true}
              activeIndex={activeImageIdx}
              onIndexChange={setActiveImageIdx}
              variant="detail"
              imageClassName="max-h-full w-full h-full object-contain"
              slidePaddingClassName="p-4 sm:p-6"
            />
            {item.sold && (
              <span className="pointer-events-none absolute top-3 left-3 sm:top-4 sm:left-4 z-10 px-3 py-1 rounded-full bg-light-outline text-pure-white text-[13px] font-semibold">
                {dict.sold}
              </span>
            )}
          </div>

          {gallery.length > 1 && (
            <div
              className="flex items-center gap-2 overflow-x-auto pb-1"
              aria-label="Product photo gallery"
            >
              {gallery.map((photoUrl, idx) => {
                const isActive = idx === activeImageIdx;
                return (
                  <button
                    key={`${photoUrl}-${idx}`}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    aria-label={`View photo ${idx + 1} of ${gallery.length}`}
                    aria-pressed={isActive}
                    className={`w-16 h-16 sm:w-[72px] sm:h-[72px] shrink-0 rounded-[12px] bg-pure-white p-1 border-2 overflow-hidden cursor-pointer nr-btn-press ${
                      isActive
                        ? 'border-brand-orange'
                        : 'border-light-outline-variant dark:border-dark-outline-variant hover:border-brand-navy/50'
                    }`}
                  >
                    <SafeImage
                      src={photoUrl}
                      alt={`${item.name} photo ${idx + 1}`}
                      category={item.category}
                      priority={true}
                      className="w-full h-full object-contain"
                    />
                  </button>
                );
              })}
            </div>
          )}

          {/* Checked by Nagri Resale Note */}
          {item.checked && (
            <div className="rounded-[16px] bg-success-container text-on-success-container p-4 flex items-start gap-3">
              <BadgeCheck className="w-6 h-6 shrink-0 mt-0.5" />
              <div className="flex flex-col gap-1 min-w-0">
                <span className="font-headline text-[16px] font-bold">
                  Checked by Nagri Resale
                </span>
                <p className="text-[14px] leading-[20px] break-words">
                  {item.checkedNote || 'Inspected by Nagri Resale team'}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Price, Details Table, Shop Card, WhatsApp & Offer */}
        <div className="lg:col-span-6 flex flex-col gap-4 min-w-0">
          <div className="flex flex-col gap-2">
            <div className="flex flex-col min-[420px]:flex-row min-[420px]:items-start justify-between gap-2 min-[420px]:gap-4">
              <h1 className="font-headline nr-page-title font-bold text-light-on-surface dark:text-dark-on-surface break-words min-w-0">
                {item.name}
              </h1>
              <span className="self-start shrink-0 px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-[12px] bg-brand-orange text-on-brand-orange font-headline text-[20px] sm:text-[22px] leading-[26px] sm:leading-[28px] font-bold tabular-nums whitespace-nowrap">
                {formatINR(item.price)}
              </span>
            </div>
            <p className="text-[14px] sm:text-[16px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {item.market === 'vehicles' ? 'Vehicles' : 'Electronics'} • {item.category} • Nagri,
              Chhattisgarh
            </p>
          </div>

          {/* Details Table */}
          <div className="rounded-[16px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden">
            <div className="px-4 py-3 bg-light-surface-container-low dark:bg-dark-surface-container border-b border-light-outline-variant dark:border-dark-outline-variant">
              <h2 className="font-headline text-[16px] font-bold text-light-on-surface dark:text-dark-on-surface">
                Item Details
              </h2>
            </div>
            <dl className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {rows.map(([label, value]) => (
                <div key={label} className="px-4 py-3 flex items-start justify-between gap-4">
                  <dt className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                    {label}
                  </dt>
                  <dd className="text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface text-right tabular-nums break-words min-w-0">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Partner Shop Card */}
          <button
            type="button"
            onClick={() => navigate({ page: 'shops', shopId: item.shopId || 'siddhi-sales' })}
            className="w-full rounded-[16px] bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-4 flex items-center justify-between gap-3 nr-card-interactive text-left cursor-pointer min-w-0"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-full bg-brand-navy text-pure-white inline-flex items-center justify-center shrink-0">
                <Store className="w-[22px] h-[22px]" />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-headline text-[16px] font-bold text-light-on-surface dark:text-dark-on-surface truncate">
                  {shop?.name || item.shopName}
                </span>
                <span className="text-[13px] sm:text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
                  {shop?.area || 'Main Road, Nagri'}
                </span>
              </div>
            </div>
            <span className="text-[13px] font-semibold text-light-primary dark:text-dark-primary shrink-0 whitespace-nowrap">
              View shop
            </span>
          </button>

          {/* Primary Actions: Save Heart + Big WhatsApp CTA */}
          <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => onToggleSave(item.id)}
              aria-pressed={isSaved}
              className="min-h-[50px] sm:min-h-[52px] px-5 sm:px-6 rounded-[10px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-[15px] font-semibold inline-flex items-center justify-center gap-2 hover:bg-light-surface-container dark:hover:bg-dark-surface-container nr-btn-press cursor-pointer"
            >
              <Heart
                className={`w-[22px] h-[22px] text-brand-orange transition-colors ${
                  isSaved ? 'fill-brand-orange' : ''
                }`}
              />
              <span>{isSaved ? 'Saved' : 'Save for later'}</span>
            </button>

            <a
              href={chatUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-h-[50px] sm:min-h-[52px] px-5 sm:px-6 rounded-[10px] bg-whatsapp text-on-whatsapp text-[15px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 nr-btn-press"
            >
              <MessageCircle className="w-[22px] h-[22px] shrink-0" />
              <span>Chat with Nagri Resale</span>
            </a>
          </div>

          {/* Make an Offer */}
          <form
            onSubmit={handleOfferSubmit}
            className="rounded-[16px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-4 flex flex-col gap-2.5"
          >
            <label
              htmlFor="offer-input"
              className="font-headline text-[16px] font-bold text-light-on-surface dark:text-dark-on-surface"
            >
              Make an offer
            </label>
            <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Enter your price and send directly to Nagri Resale on WhatsApp.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="offer-input"
                type="number"
                inputMode="numeric"
                min={100}
                step={100}
                value={offerValue}
                onChange={(e) => {
                  setOfferValue(e.target.value);
                  if (preparedOffer) setPreparedOffer(null);
                }}
                placeholder="Enter your offer (₹)"
                className="flex-1 min-h-[48px] px-4 rounded-[10px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-[16px] tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-orange"
              />
              <button
                type="submit"
                className="min-h-[48px] px-6 rounded-[10px] bg-brand-orange text-on-brand-orange text-[15px] font-semibold hover:opacity-95 nr-btn-press cursor-pointer shrink-0"
              >
                Send Offer
              </button>
            </div>

            {preparedOffer && (
              <div className="mt-1 p-3 rounded-[10px] bg-success-container text-on-success-container flex flex-wrap items-center justify-between gap-2 nr-fade-up">
                <span className="text-[13px] font-semibold tabular-nums">
                  Offer ready: {formatINR(preparedOffer.amount)} for {item.name}
                </span>
                <a
                  href={preparedOffer.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] bg-whatsapp text-on-whatsapp text-[13px] font-semibold hover:opacity-95 nr-btn-press"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Open WhatsApp</span>
                </a>
              </div>
            )}
          </form>
        </div>
      </div>
    </main>
  );
});
