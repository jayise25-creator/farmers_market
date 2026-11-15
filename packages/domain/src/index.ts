export const SUPPORTED_LOCALES = [
  'en', 'hi', 'or', 'kn', 'mr', 'bn', 'pa', 'te', 'ta', 'gu',
] as const;

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const CURRENCY_CODE_INR = 'INR' as const;
