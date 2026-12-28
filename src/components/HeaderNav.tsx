import { memo, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bike, Heart, Home, Moon, MonitorSmartphone, Store, Sun, User } from 'lucide-react';
import { t } from '../i18n';
import { Language, RouteView } from '../types';
import { AccountPanel, UserAvatar } from './AccountPanel';
import { useAuth } from './AuthContext';
import { BrandLogo } from './BrandLogo';

interface HeaderNavProps {
  route: RouteView;
  navigate: (next: RouteView) => void;
  onBack?: () => void;
  savedCount: number;
  isDark: boolean;
  onToggleDark: () => void;
  lang: Language;
  onToggleLang: () => void;
  showLangToggle?: boolean;
  showBackButton?: boolean;
  highlightSaved?: boolean;
}

export const HeaderNav = memo(function HeaderNav({
  route,
  navigate,
  onBack,
  savedCount,
  isDark,
  onToggleDark,
  lang,
  onToggleLang,
  showLangToggle = true,
  showBackButton = false,
  highlightSaved = false,
}: HeaderNavProps) {
  const dict = t(lang);
  const { user, profile } = useAuth();
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!accountOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [accountOpen]);

  const isHome = route.page === 'home';
  const isElec = route.page === 'market' && route.market === 'electronics';
  const isVeh = route.page === 'market' && route.market === 'vehicles';
  const isShops = route.page === 'shops';

  const shortLangLabel = lang === 'hi' ? 'EN' : 'हिंदी';

  return (
    <>
      <header className="bg-light-surface dark:bg-dark-surface border-b border-light-outline-variant dark:border-dark-outline-variant nr-safe-top">
        <div className="nr-container nr-safe-x py-2.5 sm:py-3 flex items-center justify-between gap-1.5 sm:gap-3">
          {/* Left Controls */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {showBackButton ? (
              <button
                type="button"
                onClick={onBack}
                className="min-h-[40px] sm:min-h-[44px] px-2.5 sm:px-3 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant inline-flex items-center gap-1 text-[12px] sm:text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high nr-btn-press whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                <span>{dict.back}</span>
              </button>
            ) : (
              showLangToggle && (
                <button
                  type="button"
                  onClick={onToggleLang}
                  aria-label={lang === 'hi' ? 'Switch to English' : 'Switch to Hindi'}
                  className="min-h-[40px] sm:min-h-[44px] px-2.5 sm:px-3 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-primary-container dark:text-dark-on-primary-container text-[12px] sm:text-[13px] font-semibold border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high nr-btn-press whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span className="hidden min-[440px]:inline">{dict.langToggleLabel}</span>
                  <span className="min-[440px]:hidden">{shortLangLabel}</span>
                </button>
              )
            )}
            <button
              type="button"
              onClick={onToggleDark}
              aria-label="Toggle dark mode"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant inline-flex items-center justify-center hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high nr-btn-press shrink-0 cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
              ) : (
                <Moon className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
              )}
            </button>
          </div>

          {/* Center Brand Logo (Home Button) */}
          <button
            type="button"
            onClick={() => navigate({ page: 'home' })}
            aria-label="Nagri Resale Home"
            title="Go to Home"
            className="flex flex-col items-center min-w-0 shrink cursor-pointer rounded-[10px] nr-btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
          >
            <BrandLogo className="h-8 min-[380px]:h-10 sm:h-12 w-auto" />
          </button>

          {/* Right Controls: Saved Counter + Desktop Account Popover */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate({ page: 'saved' })}
              aria-label={`Saved items (${savedCount})`}
              className={`min-h-[40px] sm:min-h-[44px] px-2.5 sm:px-3 rounded-full border inline-flex items-center gap-1 sm:gap-1.5 text-[12px] sm:text-[13px] font-semibold nr-btn-press shrink-0 cursor-pointer ${
                highlightSaved
                  ? 'bg-brand-orange/20 border-brand-orange text-light-on-surface dark:text-dark-on-surface'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high'
              }`}
            >
              <Heart className="w-[18px] h-[18px] sm:w-5 sm:h-5 text-brand-orange fill-brand-orange shrink-0" />
              <span className="tabular-nums">{savedCount}</span>
            </button>

            <div ref={accountRef} className="relative hidden md:block">
              <button
                type="button"
                onClick={() => setAccountOpen((prev) => !prev)}
                aria-expanded={accountOpen}
                aria-label={user ? 'Account menu' : 'Sign in with Google'}
                className="w-11 h-11 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant inline-flex items-center justify-center hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high nr-btn-press shrink-0 cursor-pointer overflow-hidden"
              >
                {user ? (
                  <UserAvatar
                    photoURL={profile?.photoURL || user.photoURL}
                    name={profile?.displayName || user.displayName}
                    sizeClass="w-11 h-11"
                  />
                ) : (
                  <User className="w-5 h-5 text-light-on-surface dark:text-dark-on-surface" />
                )}
              </button>

              {accountOpen && (
                <div
                  role="dialog"
                  aria-label="Account"
                  className="absolute right-0 top-[calc(100%+8px)] z-50 w-[290px] rounded-[16px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant shadow-xl p-3 nr-fade-up"
                >
                  <AccountPanel
                    isHi={lang === 'hi'}
                    onAfterAction={() => setAccountOpen(false)}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <nav
        aria-label="Primary navigation"
        className="sticky top-0 z-40 bg-brand-navy dark:bg-dark-surface-container-low text-pure-white border-b border-brand-orange/30 shadow-sm"
      >
        <div className="nr-container nr-safe-x flex items-center justify-between sm:justify-start gap-0.5 sm:gap-3 overflow-x-auto nr-no-scrollbar">
          <button
            type="button"
            onClick={() => navigate({ page: 'home' })}
            aria-current={isHome ? 'page' : undefined}
            className={`flex-1 sm:flex-none justify-center sm:justify-start min-h-[44px] sm:min-h-12 px-2 sm:px-3.5 inline-flex items-center gap-1 sm:gap-1.5 border-b-2 text-[12px] sm:text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
              isHome
                ? 'border-brand-orange text-pure-white'
                : 'border-transparent text-light-blue hover:text-pure-white'
            }`}
          >
            <Home className="w-4 h-4 sm:w-[18px] sm:h-[18px] shrink-0" />
            <span>{dict.navHome}</span>
          </button>

          <button
            type="button"
            onClick={() => navigate({ page: 'market', market: 'electronics' })}
            aria-current={isElec ? 'page' : undefined}
            className={`flex-1 sm:flex-none justify-center sm:justify-start min-h-[44px] sm:min-h-12 px-2 sm:px-3.5 inline-flex items-center gap-1 sm:gap-1.5 border-b-2 text-[12px] sm:text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
              isElec
                ? 'border-brand-orange text-pure-white'
                : 'border-transparent text-light-blue hover:text-pure-white'
            }`}
          >
            <MonitorSmartphone className="w-4 h-4 sm:w-[18px] sm:h-[18px] shrink-0" />
            <span>{dict.navElectronics}</span>
          </button>

          <button
            type="button"
            onClick={() => navigate({ page: 'market', market: 'vehicles' })}
            aria-current={isVeh ? 'page' : undefined}
            className={`flex-1 sm:flex-none justify-center sm:justify-start min-h-[44px] sm:min-h-12 px-2 sm:px-3.5 inline-flex items-center gap-1 sm:gap-1.5 border-b-2 text-[12px] sm:text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
              isVeh
                ? 'border-brand-orange text-pure-white'
                : 'border-transparent text-light-blue hover:text-pure-white'
            }`}
          >
            <Bike className="w-4 h-4 sm:w-[18px] sm:h-[18px] shrink-0" />
            <span>{dict.navVehicles}</span>
          </button>

          <button
            type="button"
            onClick={() => navigate({ page: 'shops' })}
            aria-current={isShops ? 'page' : undefined}
            className={`flex-1 sm:flex-none justify-center sm:justify-start min-h-[44px] sm:min-h-12 px-2 sm:px-3.5 inline-flex items-center gap-1 sm:gap-1.5 border-b-2 text-[12px] sm:text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
              isShops
                ? 'border-brand-orange text-pure-white'
                : 'border-transparent text-light-blue hover:text-pure-white'
            }`}
          >
            <Store className="w-4 h-4 sm:w-[18px] sm:h-[18px] shrink-0" />
            <span>{dict.navShops}</span>
          </button>
        </div>
      </nav>
    </>
  );
});
