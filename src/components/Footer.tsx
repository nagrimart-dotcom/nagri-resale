import { memo } from 'react';
import { t } from '../i18n';
import { Language, RouteView } from '../types';
import { BrandLogo } from './BrandLogo';

interface FooterProps {
  navigate: (next: RouteView) => void;
  lang: Language;
  taglineOverride?: string;
  showSavedLink?: boolean;
}

export const Footer = memo(function Footer({
  navigate,
  lang,
  taglineOverride,
  showSavedLink = true,
}: FooterProps) {
  const dict = t(lang);

  return (
    <footer className="bg-light-surface dark:bg-dark-surface border-t border-light-outline-variant dark:border-dark-outline-variant pt-5 sm:pt-6 nr-safe-bottom mt-auto">
      <div className="nr-container nr-safe-x flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left text-light-on-surface-variant dark:text-dark-on-surface-variant">
        <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => {
              navigate({ page: 'home' });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-label="Nagri Resale Home"
            title="Go to Home"
            className="cursor-pointer rounded-[8px] nr-btn-press shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
          >
            <BrandLogo className="h-8 sm:h-9 w-auto" />
          </button>
          <p className="text-[13px] sm:text-[14px] leading-[20px]">
            {taglineOverride || dict.footerTagline}
          </p>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          {showSavedLink && (
            <button
              type="button"
              onClick={() => navigate({ page: 'saved' })}
              className="min-h-[36px] text-[13px] font-semibold hover:underline cursor-pointer nr-btn-press"
            >
              {dict.savedItems}
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate({ page: 'admin' })}
            className="min-h-[36px] text-[13px] font-semibold hover:underline cursor-pointer nr-btn-press"
          >
            {dict.admin}
          </button>
        </div>
      </div>
    </footer>
  );
});
