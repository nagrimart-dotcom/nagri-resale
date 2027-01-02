import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { buildWhatsAppUrl, formatINR } from '../data/seed';
import { Language, ListingItem } from '../types';

export interface QuickChatQuestion {
  id: string;
  en: string;
  hi: string;
}

export const QUICK_CHAT_QUESTIONS: readonly QuickChatQuestion[] = [
  {
    id: 'available',
    en: 'Is this product still available?',
    hi: 'क्या यह सामान अभी उपलब्ध है?',
  },
  {
    id: 'negotiable',
    en: 'Is the price negotiable?',
    hi: 'क्या कीमत में कुछ कम हो सकता है?',
  },
  {
    id: 'photos',
    en: 'Can you share more photos?',
    hi: 'क्या आप इसकी और फोटो भेज सकते हैं?',
  },
  {
    id: 'condition',
    en: 'Is the product in good condition?',
    hi: 'क्या यह सामान अच्छी कंडीशन में है?',
  },
  {
    id: 'billBox',
    en: 'Do you have the original bill and box?',
    hi: 'क्या इसका ओरिजिनल बिल और बॉक्स है?',
  },
  {
    id: 'repaired',
    en: 'Has the product been repaired?',
    hi: 'क्या इस सामान की कभी रिपेयरिंग हुई है?',
  },
  {
    id: 'reason',
    en: 'Why are you selling this product?',
    hi: 'आप यह सामान क्यों बेच रहे हैं?',
  },
  {
    id: 'inspect',
    en: 'Can I inspect the product before buying?',
    hi: 'क्या मैं खरीदने से पहले इसे देख सकता हूँ?',
  },
] as const;

export function buildQuickChatMessage(params: {
  item: Pick<ListingItem, 'id' | 'name' | 'price'>;
  lang: Language;
  selectedQuestionIds: readonly string[];
  customMessage: string;
}): string {
  const { item, lang, selectedQuestionIds, customMessage } = params;
  const trimmedCustom = customMessage.trim();
  const idSet = new Set(selectedQuestionIds);
  const selectedTexts = QUICK_CHAT_QUESTIONS.filter((q) => idSet.has(q.id)).map((q) => q[lang]);
  const priceText = formatINR(item.price);
  const listingId = item.id?.trim();

  if (lang === 'hi') {
    const lines: string[] = [
      'नमस्ते! मुझे इस सामान में रुचि है।',
      `सामान: ${item.name}`,
    ];
    if (listingId) lines.push(`लिस्टिंग ID: ${listingId}`);
    lines.push(`कीमत: ${priceText}`);

    if (selectedTexts.length > 0) {
      lines.push('मेरे कुछ सवाल हैं:');
      for (const text of selectedTexts) {
        lines.push(`- ${text}`);
      }
    }
    if (trimmedCustom) {
      lines.push(selectedTexts.length > 0 ? `अतिरिक्त संदेश: ${trimmedCustom}` : `मेरा संदेश: ${trimmedCustom}`);
    }
    return lines.join('\n');
  }

  const lines: string[] = [
    "Hello! I'm interested in this product.",
    `Product: ${item.name}`,
  ];
  if (listingId) lines.push(`Listing ID: ${listingId}`);
  lines.push(`Price: ${priceText}`);

  if (selectedTexts.length > 0) {
    lines.push('My questions:');
    for (const text of selectedTexts) {
      lines.push(`- ${text}`);
    }
  }
  if (trimmedCustom) {
    lines.push(selectedTexts.length > 0 ? `Additional message: ${trimmedCustom}` : `Message: ${trimmedCustom}`);
  }
  return lines.join('\n');
}

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12.04 2C6.51 2 2.02 6.49 2.02 12.02c0 1.77.46 3.5 1.34 5.02L2 22l5.1-1.34a9.97 9.97 0 0 0 4.94 1.31h.01c5.52 0 10.02-4.49 10.02-10.02C22.07 6.49 17.56 2 12.04 2Zm5.84 14.13c-.24.69-1.42 1.32-1.97 1.4-.5.08-1.15.11-1.85-.11-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.3-5.06-4.5-.15-.2-1.2-1.6-1.2-3.05 0-1.45.76-2.16 1.03-2.46.27-.3.59-.37.79-.37.2 0 .4 0 .57.01.18.01.43-.07.67.51.24.59.84 2.05.91 2.2.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.17-.31.39-.44.52-.15.15-.3.31-.13.6.17.3.77 1.27 1.65 2.06 1.13 1.01 2.09 1.32 2.38 1.47.3.15.47.12.64-.07.17-.2.74-.86.94-1.16.2-.3.39-.25.66-.15.27.1 1.72.81 2.02.96.3.15.49.22.57.35.07.12.07.71-.17 1.4Z" />
    </svg>
  );
}

interface QuickChatProps {
  item: Pick<ListingItem, 'id' | 'name' | 'price' | 'sold'>;
  lang: Language;
}

export const QuickChat = memo(function QuickChat({ item, lang }: QuickChatProps) {
  const [chatLang, setChatLang] = useState<Language>(lang);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [customMessage, setCustomMessage] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  // Reset Quick Chat state only when navigating to a different product listing
  useEffect(() => {
    setSelectedIds([]);
    setCustomMessage('');
    setValidationError(null);
  }, [item.id]);

  // Keep Quick Chat language aligned with site language without clearing selections
  useEffect(() => {
    setChatLang(lang);
  }, [lang]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const hasContent = selectedIds.length > 0 || customMessage.trim().length > 0;

  const toggleQuestion = useCallback(
    (questionId: string) => {
      if (item.sold) return;
      setSelectedIds((prev) =>
        prev.includes(questionId)
          ? prev.filter((id) => id !== questionId)
          : [...prev, questionId]
      );
      setValidationError(null);
    },
    [item.sold]
  );

  const handleReset = useCallback(() => {
    setSelectedIds([]);
    setCustomMessage('');
    setValidationError(null);
  }, []);

  const handleEmptySubmit = useCallback(() => {
    if (item.sold) return;
    setValidationError(
      chatLang === 'hi'
        ? 'कृपया कम से कम एक सवाल चुनें या अपना संदेश लिखें।'
        : 'Please select at least one question or type your message.'
    );
  }, [chatLang, item.sold]);

  const whatsappUrl = useMemo(() => {
    if (!hasContent || item.sold) return '';
    const message = buildQuickChatMessage({
      item,
      lang: chatLang,
      selectedQuestionIds: selectedIds,
      customMessage,
    });
    return buildWhatsAppUrl(message);
  }, [hasContent, item, chatLang, selectedIds, customMessage]);

  const inputId = `quick-chat-input-${item.id}`;

  return (
    <section
      aria-labelledby={`quick-chat-heading-${item.id}`}
      className={`rounded-[16px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-4 flex flex-col gap-3.5 ${
        item.sold ? 'opacity-65' : ''
      }`}
    >
      {/* Header + Bilingual Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h2
            id={`quick-chat-heading-${item.id}`}
            className="font-headline text-[16px] font-bold text-light-on-surface dark:text-dark-on-surface"
          >
            Quick Chat
          </h2>
          {selectedIds.length > 0 && (
            <span
              className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container dark:bg-emerald-950/80 dark:text-emerald-200 text-[11px] font-bold tabular-nums"
              aria-live="polite"
            >
              {selectedIds.length}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {hasContent && !item.sold && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-[8px] text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer nr-btn-press"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>{chatLang === 'hi' ? 'साफ़ करें' : 'Reset'}</span>
            </button>
          )}

          <div
            role="group"
            aria-label="Quick Chat language"
            className="inline-flex items-center p-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant"
          >
            <button
              type="button"
              onClick={() => {
                setChatLang('en');
                setValidationError(null);
              }}
              aria-pressed={chatLang === 'en'}
              className={`min-h-[30px] px-3 rounded-full text-[12px] font-semibold cursor-pointer nr-btn-press transition-colors duration-150 ${
                chatLang === 'en'
                  ? 'bg-brand-navy text-pure-white dark:bg-dark-primary dark:text-dark-on-primary shadow-sm'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => {
                setChatLang('hi');
                setValidationError(null);
              }}
              aria-pressed={chatLang === 'hi'}
              className={`min-h-[30px] px-3 rounded-full text-[12px] font-semibold cursor-pointer nr-btn-press transition-colors duration-150 ${
                chatLang === 'hi'
                  ? 'bg-brand-navy text-pure-white dark:bg-dark-primary dark:text-dark-on-primary shadow-sm'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
              }`}
            >
              हिंदी
            </button>
          </div>
        </div>
      </div>

      <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant -mt-1">
        {item.sold
          ? chatLang === 'hi'
            ? 'यह सामान बिक चुका है। Quick Chat बंद है।'
            : 'This item has been sold. Quick Chat is disabled.'
          : chatLang === 'hi'
          ? 'एक या अधिक सवाल चुनें या अपना संदेश लिखकर WhatsApp पर भेजें।'
          : 'Tap one or more questions below, or type your own message to send on WhatsApp.'}
      </p>

      {/* Suggested Question Pills */}
      <div
        role="group"
        aria-label={chatLang === 'hi' ? 'सुझाए गए सवाल' : 'Suggested questions'}
        className="flex flex-wrap gap-2"
      >
        {QUICK_CHAT_QUESTIONS.map((q) => {
          const isSelected = selectedSet.has(q.id);
          return (
            <button
              key={q.id}
              type="button"
              disabled={item.sold}
              aria-pressed={isSelected}
              onClick={() => toggleQuestion(q.id)}
              className={`inline-flex items-center gap-1.5 text-left rounded-full px-3.5 py-2 text-[13px] font-medium border cursor-pointer nr-btn-press transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-60 ${
                isSelected
                  ? 'bg-success-container text-on-success-container border-success dark:bg-emerald-950/75 dark:text-emerald-200 dark:border-emerald-500 shadow-xs'
                  : 'bg-light-blue text-brand-navy border-brand-navy/20 dark:bg-dark-surface-container dark:text-dark-primary dark:border-dark-outline-variant hover:border-brand-navy/45 dark:hover:border-dark-primary/50'
              }`}
            >
              {isSelected && <Check className="w-3.5 h-3.5 shrink-0 nr-tab-pop" />}
              <span className="leading-[18px]">{q[chatLang]}</span>
            </button>
          );
        })}
      </div>

      {/* Optional Custom Message Input */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={inputId} className="sr-only">
          {chatLang === 'hi' ? 'अपना संदेश लिखें' : 'Custom message'}
        </label>
        <input
          id={inputId}
          type="text"
          disabled={item.sold}
          maxLength={400}
          value={customMessage}
          onChange={(e) => {
            setCustomMessage(e.target.value);
            if (validationError) setValidationError(null);
          }}
          placeholder="Ask the seller about this product..."
          className="w-full min-h-[46px] px-4 rounded-[10px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-[15px] placeholder:text-light-on-surface-variant/80 dark:placeholder:text-dark-on-surface-variant/75 focus:outline-none focus:ring-2 focus:ring-brand-orange disabled:cursor-not-allowed"
        />
        {validationError && (
          <p
            role="alert"
            className="text-[12px] font-semibold text-light-error dark:text-dark-error nr-fade-up"
          >
            {validationError}
          </p>
        )}
      </div>

      {/* Main WhatsApp Action Button */}
      {item.sold ? (
        <button
          type="button"
          disabled
          aria-disabled="true"
          className="w-full min-h-[50px] px-5 rounded-[10px] bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline-variant dark:border-dark-outline-variant text-[15px] font-semibold inline-flex items-center justify-center gap-2 cursor-not-allowed opacity-75"
        >
          <WhatsAppIcon className="w-[20px] h-[20px] shrink-0" />
          <span>{chatLang === 'hi' ? 'बिक चुका है — चैट बंद' : 'Sold Out — Chat Disabled'}</span>
        </button>
      ) : hasContent ? (
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full min-h-[50px] px-5 rounded-[10px] bg-whatsapp text-on-whatsapp text-[15px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 nr-btn-press"
        >
          <WhatsAppIcon className="w-[20px] h-[20px] shrink-0" />
          <span>
            {chatLang === 'hi' ? 'WhatsApp पर भेजें' : 'Send on WhatsApp'}
          </span>
        </a>
      ) : (
        <button
          type="button"
          onClick={handleEmptySubmit}
          className="w-full min-h-[50px] px-5 rounded-[10px] bg-whatsapp text-on-whatsapp text-[15px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 nr-btn-press cursor-pointer"
        >
          <WhatsAppIcon className="w-[20px] h-[20px] shrink-0" />
          <span>
            {chatLang === 'hi' ? 'WhatsApp पर भेजें' : 'Send on WhatsApp'}
          </span>
        </button>
      )}
    </section>
  );
});
