import { memo } from 'react';

export const LOGO_SRC = '/assets/aistudio/Picsart_26-12-27_10-54-26-987_60742792.png';

interface BrandLogoProps {
  className?: string;
}

export const BrandLogo = memo(function BrandLogo({
  className = 'h-10 sm:h-12 w-auto',
}: BrandLogoProps) {
  return (
    <span className="inline-flex items-center justify-center dark:bg-pure-white/95 dark:px-2 dark:py-0.5 dark:rounded-[10px] transition-colors duration-150">
      <img
        src={LOGO_SRC}
        alt="Nagri Resale — Buy, Sell, Resale"
        decoding="async"
        className={`${className} max-w-full object-contain select-none`}
      />
    </span>
  );
});
