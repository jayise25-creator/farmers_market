'use client';

import * as React from 'react';
import { getMessages, type AppMessages } from './dictionaries';
import { LOCALE_LABELS, normalizeLocale, SUPPORTED_LOCALES, type SupportedLocale } from './locales';
import { Select } from '@/components/ui/select';
import { Label } from '@/components/ui/label';

const LOCALE_STORAGE_KEY = 'fm_preferred_locale';

interface LocaleContextValue {
  locale: SupportedLocale;
  messages: AppMessages;
  setLocale: (next: SupportedLocale) => void;
}

const LocaleContext = React.createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = React.useState<SupportedLocale>('en');

  React.useEffect(() => {
    const stored = typeof window !== 'undefined' ? window.localStorage.getItem(LOCALE_STORAGE_KEY) : null;
    const initial = normalizeLocale(stored);
    setLocaleState(initial);
    document.documentElement.lang = initial;
  }, []);

  const setLocale = React.useCallback((next: SupportedLocale) => {
    const normalized = normalizeLocale(next);
    setLocaleState(normalized);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, normalized);
    }
    document.documentElement.lang = normalized;
  }, []);

  const messages = React.useMemo(() => getMessages(locale), [locale]);

  return (
    <LocaleContext.Provider value={{ locale, messages, setLocale }}>
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale(): LocaleContextValue {
  const ctx = React.useContext(LocaleContext);
  if (!ctx) {
    throw new Error('useLocale must be used inside LocaleProvider.');
  }
  return ctx;
}

export function LocaleSwitcher({
  onLocaleSync,
}: {
  onLocaleSync?: (locale: SupportedLocale) => Promise<void> | void;
}) {
  const { locale, messages, setLocale } = useLocale();
  const id = React.useId();

  return (
    <div className="flex items-center gap-2">
      <Label htmlFor={id} className="sr-only sm:not-sr-only sm:text-xs sm:text-[var(--muted-foreground)]">
        {messages.languageLabel}
      </Label>
      <Select
        id={id}
        aria-label={messages.languageLabel}
        value={locale}
        onChange={(event) => {
          const next = normalizeLocale(event.target.value);
          setLocale(next);
          void onLocaleSync?.(next);
        }}
        className="h-9 w-auto min-w-[140px] text-xs"
      >
        {SUPPORTED_LOCALES.map((code) => (
          <option key={code} value={code}>
            {LOCALE_LABELS[code]}
          </option>
        ))}
      </Select>
    </div>
  );
}
