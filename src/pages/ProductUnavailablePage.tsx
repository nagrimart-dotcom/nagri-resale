import { memo } from 'react';
import { ArrowLeft, PackageX, Search } from 'lucide-react';
import { RouteView } from '../types';

interface ProductUnavailablePageProps {
  navigate: (next: RouteView) => void;
}

export const ProductUnavailablePage = memo(function ProductUnavailablePage({
  navigate,
}: ProductUnavailablePageProps) {
  return (
    <main className="flex-1 nr-container nr-safe-x py-10 sm:py-16 flex items-center justify-center">
      <section className="w-full max-w-md rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-6 sm:p-8 text-center flex flex-col items-center gap-4 shadow-sm nr-fade-up">
        <div className="w-16 h-16 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-brand-navy dark:text-dark-primary inline-flex items-center justify-center">
          <PackageX className="w-8 h-8" />
        </div>
        <div className="flex flex-col gap-1.5">
          <h1 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface">
            Product No Longer Available
          </h1>
          <p className="text-[14px] leading-[21px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            This listing has been permanently removed or the link is no longer valid. Browse Nagri
            Resale for other verified items available in Nagri.
          </p>
        </div>
        <div className="w-full flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => navigate({ page: 'home' })}
            className="flex-1 min-h-[46px] px-4 rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface inline-flex items-center justify-center gap-2 hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer nr-btn-press"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Back to Home</span>
          </button>
          <button
            type="button"
            onClick={() => navigate({ page: 'search' })}
            className="flex-1 min-h-[46px] px-4 rounded-[10px] bg-brand-navy text-pure-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 cursor-pointer nr-btn-press"
          >
            <Search className="w-4 h-4 shrink-0" />
            <span>Browse Items</span>
          </button>
        </div>
      </section>
    </main>
  );
});
