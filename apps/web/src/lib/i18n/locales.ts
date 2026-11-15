export const SUPPORTED_LOCALES = [
  'en',
  'hi',
  'or',
  'kn',
  'mr',
  'bn',
  'pa',
  'te',
  'ta',
  'gu',
] as const;

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const LOCALE_LABELS: Record<SupportedLocale, string> = {
  en: 'English',
  hi: 'हिन्दी (Hindi)',
  or: 'ଓଡ଼ିଆ (Odia)',
  kn: 'ಕನ್ನಡ (Kannada)',
  mr: 'मराठी (Marathi)',
  bn: 'বাংলা (Bengali)',
  pa: 'ਪੰਜਾਬੀ (Punjabi)',
  te: 'తెలుగు (Telugu)',
  ta: 'தமிழ் (Tamil)',
  gu: 'ગુજરાતી (Gujarati)',
};

export function normalizeLocale(input?: string | null): SupportedLocale {
  if (!input) return 'en';
  const lower = input.toLowerCase();
  return (SUPPORTED_LOCALES as readonly string[]).includes(lower)
    ? (lower as SupportedLocale)
    : 'en';
}
