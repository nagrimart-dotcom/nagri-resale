import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Check, Loader2, Pencil, X } from 'lucide-react';
import { ProductFieldPatch } from '../utils/products';

export type InlineEditorKind =
  | 'text'
  | 'textarea'
  | 'year'
  | 'price'
  | 'km'
  | 'select';

export interface InlineFieldConfig {
  key: string;
  label: string;
  kind: InlineEditorKind;
  initialValue: string;
  options?: Array<{ value: string; label: string }>;
  allowCustom?: boolean;
  placeholder?: string;
  maxLength?: number;
  required?: boolean;
  buildPatch: (draftValue: string) => ProductFieldPatch;
}

const CUSTOM_OPTION_VALUE = '__custom__';

function extractNumericKm(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '');
  return digits;
}

export function formatKmValue(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'Not specified';
  if (/not specified/i.test(trimmed)) return 'Not specified';
  if (/^\d+$/.test(trimmed)) {
    return `${Number(trimmed).toLocaleString('en-IN')} km`;
  }
  return trimmed;
}

interface InlineEditPencilProps {
  label: string;
  onClick: () => void;
  subtle?: boolean;
}

export function InlineEditPencil({ label, onClick, subtle = false }: InlineEditPencilProps) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={`Edit ${label}`}
      aria-label={`Edit ${label}`}
      className={`inline-flex items-center justify-center shrink-0 min-w-[30px] min-h-[30px] p-1.5 rounded-[8px] cursor-pointer nr-btn-press transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange ${
        subtle
          ? 'text-on-success-container/80 hover:text-on-success-container hover:bg-black/10'
          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-brand-navy dark:hover:text-dark-primary hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high border border-transparent hover:border-light-outline-variant dark:hover:border-dark-outline-variant'
      }`}
    >
      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
    </button>
  );
}

interface InlineFieldEditorFormProps {
  config: InlineFieldConfig;
  saving: boolean;
  onSave: (patch: ProductFieldPatch, label: string) => Promise<string | null>;
  onCancel: () => void;
  compact?: boolean;
}

export function InlineFieldEditorForm({
  config,
  saving,
  onSave,
  onCancel,
  compact = false,
}: InlineFieldEditorFormProps) {
  const isSelectWithOptions = config.kind === 'select' && (config.options?.length ?? 0) > 0;
  const knownOptionValues = new Set((config.options || []).map((o) => o.value));
  const initialMatchesOption = knownOptionValues.has(config.initialValue);

  const [value, setValue] = useState<string>(() => {
    if (config.kind === 'km') {
      return extractNumericKm(config.initialValue);
    }
    return config.initialValue;
  });
  const [useCustom, setUseCustom] = useState<boolean>(
    () => Boolean(isSelectWithOptions && config.allowCustom && config.initialValue && !initialMatchesOption)
  );
  const [kmNotSpecified, setKmNotSpecified] = useState<boolean>(
    () => config.kind === 'km' && !extractNumericKm(config.initialValue)
  );
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (el) {
      el.focus({ preventScroll: true });
      if (el instanceof HTMLInputElement && el.type === 'text') {
        el.select();
      }
    }
  }, []);

  const validateAndSubmit = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (saving) return;
    setError(null);

    let finalValue = value.trim();

    if (config.kind === 'year') {
      const parsed = Number(finalValue);
      if (!finalValue || !Number.isInteger(parsed) || parsed < 1950 || parsed > 2100) {
        setError('Enter a valid year between 1950 and 2100.');
        return;
      }
      finalValue = String(parsed);
    } else if (config.kind === 'price') {
      const parsed = Number(finalValue);
      if (finalValue === '' || !Number.isFinite(parsed) || parsed < 0 || parsed > 100000000) {
        setError('Enter a valid price between 0 and 10,00,00,000.');
        return;
      }
      finalValue = String(parsed);
    } else if (config.kind === 'km') {
      if (kmNotSpecified || !finalValue) {
        finalValue = 'Not specified';
      } else {
        const parsed = Number(finalValue);
        if (!Number.isFinite(parsed) || parsed < 0 || parsed > 2000000) {
          setError('Enter a valid KM number (0–20,00,000) or tap Not specified.');
          return;
        }
        finalValue = formatKmValue(String(Math.round(parsed)));
      }
    } else {
      if (config.required && !finalValue) {
        setError(`${config.label} cannot be empty.`);
        return;
      }
      if (config.maxLength && finalValue.length > config.maxLength) {
        setError(`${config.label} must be ${config.maxLength} characters or less.`);
        return;
      }
    }

    const patch = config.buildPatch(finalValue);
    const errMsg = await onSave(patch, config.label);
    if (errMsg) {
      setError(errMsg);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onCancel();
      return;
    }
    if (config.kind === 'textarea') {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        void validateAndSubmit();
      }
    }
  };

  const baseControlClass =
    'w-full min-w-0 min-h-[40px] sm:min-h-[36px] px-3 rounded-[9px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface text-[16px] sm:text-[13px] font-medium focus:outline-none focus:ring-2 focus:ring-brand-orange disabled:opacity-60';

  return (
    <form
      onSubmit={(e) => {
        void validateAndSubmit(e);
      }}
      className={`w-full min-w-0 flex flex-col gap-2 ${compact ? '' : 'pt-1'}`}
    >
      {config.kind === 'textarea' ? (
        <div className="flex flex-col gap-1 min-w-0">
          <textarea
            ref={(node) => {
              inputRef.current = node;
            }}
            rows={3}
            maxLength={config.maxLength}
            value={value}
            disabled={saving}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={config.placeholder || `Enter ${config.label.toLowerCase()}`}
            aria-label={config.label}
            className={`${baseControlClass} py-2 resize-y min-h-[76px] leading-[20px]`}
          />
          {config.maxLength && (
            <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant text-right tabular-nums">
              {value.length}/{config.maxLength}
            </span>
          )}
        </div>
      ) : isSelectWithOptions ? (
        <div className="flex flex-col gap-2 min-w-0">
          <select
            ref={(node) => {
              if (!useCustom) inputRef.current = node;
            }}
            value={useCustom ? CUSTOM_OPTION_VALUE : value}
            disabled={saving}
            aria-label={config.label}
            onKeyDown={handleKeyDown}
            onChange={(e) => {
              const next = e.target.value;
              if (next === CUSTOM_OPTION_VALUE) {
                setUseCustom(true);
                setValue(knownOptionValues.has(value) ? '' : value);
              } else {
                setUseCustom(false);
                setValue(next);
              }
            }}
            className={baseControlClass}
          >
            {config.options?.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
            {config.allowCustom && (
              <option value={CUSTOM_OPTION_VALUE}>Custom value…</option>
            )}
          </select>
          {useCustom && (
            <input
              ref={(node) => {
                if (useCustom) inputRef.current = node;
              }}
              type="text"
              maxLength={config.maxLength || 80}
              value={value}
              disabled={saving}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={config.placeholder || `Enter custom ${config.label.toLowerCase()}`}
              aria-label={`Custom ${config.label}`}
              className={baseControlClass}
            />
          )}
        </div>
      ) : config.kind === 'km' ? (
        <div className="flex flex-col gap-2 min-w-0">
          <input
            ref={(node) => {
              inputRef.current = node;
            }}
            type="number"
            inputMode="numeric"
            min={0}
            max={2000000}
            step={1}
            disabled={saving || kmNotSpecified}
            value={kmNotSpecified ? '' : value}
            onChange={(e) => {
              setKmNotSpecified(false);
              setValue(e.target.value);
            }}
            onKeyDown={handleKeyDown}
            placeholder="e.g. 45000"
            aria-label={config.label}
            className={`${baseControlClass} tabular-nums`}
          />
          <label className="inline-flex items-center gap-2 text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer select-none">
            <input
              type="checkbox"
              checked={kmNotSpecified}
              disabled={saving}
              onChange={(e) => {
                const checked = e.target.checked;
                setKmNotSpecified(checked);
                if (!checked && !value) setValue('');
              }}
              className="w-4 h-4 rounded accent-brand-orange"
            />
            <span>Mark as &ldquo;Not specified&rdquo;</span>
          </label>
        </div>
      ) : (
        <input
          ref={(node) => {
            inputRef.current = node;
          }}
          type={config.kind === 'year' || config.kind === 'price' ? 'number' : 'text'}
          inputMode={config.kind === 'year' || config.kind === 'price' ? 'numeric' : undefined}
          min={config.kind === 'year' ? 1950 : config.kind === 'price' ? 0 : undefined}
          max={config.kind === 'year' ? 2100 : config.kind === 'price' ? 100000000 : undefined}
          step={config.kind === 'year' || config.kind === 'price' ? 1 : undefined}
          maxLength={config.kind === 'text' ? config.maxLength : undefined}
          value={value}
          disabled={saving}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={config.placeholder || `Enter ${config.label.toLowerCase()}`}
          aria-label={config.label}
          className={`${baseControlClass} ${
            config.kind === 'year' || config.kind === 'price' ? 'tabular-nums' : ''
          }`}
        />
      )}

      {error && (
        <p role="alert" className="text-[12px] font-medium text-light-error dark:text-dark-error">
          {error}
        </p>
      )}

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="min-h-[38px] sm:min-h-[34px] px-3 rounded-[8px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface text-[13px] font-semibold inline-flex items-center gap-1.5 hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer disabled:opacity-50 nr-btn-press"
        >
          <X className="w-3.5 h-3.5 shrink-0" />
          <span>Cancel</span>
        </button>
        <button
          type="submit"
          disabled={saving}
          className="min-h-[38px] sm:min-h-[34px] px-3.5 rounded-[8px] bg-brand-orange text-on-brand-orange text-[13px] font-semibold inline-flex items-center gap-1.5 hover:opacity-95 cursor-pointer disabled:opacity-60 nr-btn-press"
        >
          {saving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <Check className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{saving ? 'Saving…' : 'Save'}</span>
        </button>
      </div>
    </form>
  );
}
