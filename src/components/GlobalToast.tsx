import { memo } from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { useProducts } from './ProductsContext';

export const GlobalToast = memo(function GlobalToast() {
  const { toast, dismissToast } = useProducts();
  if (!toast) return null;

  const toneClass =
    toast.tone === 'error'
      ? 'bg-light-error-container text-light-on-error-container border-light-error/30'
      : toast.tone === 'warning'
      ? 'bg-brand-orange text-on-brand-orange border-dark-navy/15'
      : 'bg-success-container text-on-success-container border-success/30';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-md pointer-events-none"
    >
      <div
        className={`pointer-events-auto rounded-[12px] border shadow-lg px-4 py-3 flex items-start gap-2.5 text-[13px] font-semibold nr-fade-up ${toneClass}`}
      >
        {toast.tone === 'success' ? (
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
        ) : (
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        )}
        <span className="flex-1 min-w-0 break-words leading-[18px]">{toast.message}</span>
        <button
          type="button"
          onClick={dismissToast}
          aria-label="Dismiss notification"
          className="p-0.5 rounded-md opacity-75 hover:opacity-100 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
});
