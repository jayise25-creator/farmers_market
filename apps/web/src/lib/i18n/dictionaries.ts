import { normalizeLocale, type SupportedLocale } from './locales';

export interface AppMessages {
  brandName: string;
  tagline: string;
  languageLabel: string;
  common: {
    loading: string;
    saveDraft: string;
    saving: string;
    submit: string;
    submitting: string;
    back: string;
    next: string;
    signOut: string;
    retry: string;
    requiredField: string;
  };
  auth: {
    title: string;
    subtitle: string;
    phoneLabel: string;
    phonePlaceholder: string;
    phoneHint: string;
    sendOtp: string;
    sendingOtp: string;
    otpLabel: string;
    otpPlaceholder: string;
    verifyAndContinue: string;
    verifying: string;
    changePhone: string;
    otpSentBanner: string;
    devOtpHint: string;
    signedInRedirecting: string;
  };
  onboarding: {
    title: string;
    subtitle: string;
    individualLabel: string;
    organisationLabel: string;
    status: {
      NOT_STARTED: string;
      DRAFT: string;
      SUBMITTED: string;
      PENDING_VERIFICATION: string;
      VERIFIED: string;
      REJECTED: string;
    };
    steps: {
      buyerType: string;
      details: string;
      review: string;
    };
    fields: {
      contactName: string;
      contactEmail: string;
      operatingState: string;
      operatingDistrict: string;
      preferredLocale: string;
      legalName: string;
      tradeName: string;
      organisationType: string;
      contactPhone: string;
      businessAddress: string;
      registeredAddress: string;
    };
    reviewHeading: string;
    submittedNotice: string;
    draftSavedNotice: string;
    profileUpdatedNotice: string;
  };
}

const en: AppMessages = {
  brandName: 'KisanSetu Marketplace',
  tagline: 'Direct farmer-first agricultural trade',
  languageLabel: 'Language',
  common: {
    loading: 'Loading...',
    saveDraft: 'Save draft',
    saving: 'Saving...',
    submit: 'Submit onboarding',
    submitting: 'Submitting...',
    back: 'Back',
    next: 'Continue',
    signOut: 'Sign out',
    retry: 'Try again',
    requiredField: 'Required',
  },
  auth: {
    title: 'Sign in to Buyer Portal',
    subtitle: 'Enter your mobile number to receive a one-time verification code.',
    phoneLabel: 'Mobile number (E.164)',
    phonePlaceholder: '+919876543210',
    phoneHint: 'Include country code, e.g. +91 for India.',
    sendOtp: 'Send verification code',
    sendingOtp: 'Sending code...',
    otpLabel: '6-digit verification code',
    otpPlaceholder: '123456',
    verifyAndContinue: 'Verify & continue',
    verifying: 'Verifying...',
    changePhone: 'Use a different number',
    otpSentBanner: 'Verification code sent. Check your messages (or API console in dev mode).',
    devOtpHint: 'Dev mode: check the API terminal output for [DEV OTP] code.',
    signedInRedirecting: 'Signed in! Redirecting to buyer onboarding...',
  },
  onboarding: {
    title: 'Buyer Onboarding',
    subtitle: 'Complete your buyer profile to start sourcing directly from verified farmers.',
    individualLabel: 'Individual Buyer',
    organisationLabel: 'Organisation / Business Buyer',
    status: {
      NOT_STARTED: 'Not started',
      DRAFT: 'Draft saved',
      SUBMITTED: 'Submitted',
      PENDING_VERIFICATION: 'Pending verification',
      VERIFIED: 'Verified',
      REJECTED: 'Rejected',
    },
    steps: {
      buyerType: 'Buyer type',
      details: 'Profile details',
      review: 'Review & submit',
    },
    fields: {
      contactName: 'Full name',
      contactEmail: 'Contact email',
      operatingState: 'Operating state',
      operatingDistrict: 'Operating district',
      preferredLocale: 'Preferred language',
      legalName: 'Registered legal name',
      tradeName: 'Trade / brand name',
      organisationType: 'Organisation type',
      contactPhone: 'Organisation phone',
      businessAddress: 'Business address',
      registeredAddress: 'Registered address',
    },
    reviewHeading: 'Review your onboarding details before submission',
    submittedNotice: 'Your onboarding has been submitted. Verification status is managed separately.',
    draftSavedNotice: 'Draft saved safely.',
    profileUpdatedNotice: 'Profile preferences updated.',
  },
};

const hi: AppMessages = {
  brandName: 'किसानसेतु मार्केटप्लेस',
  tagline: 'किसान-प्रथम प्रत्यक्ष कृषि व्यापार',
  languageLabel: 'भाषा',
  common: {
    loading: 'लोड हो रहा है...',
    saveDraft: 'ड्राफ्ट सहेजें',
    saving: 'सहेजा जा रहा है...',
    submit: 'ऑनबोर्डिंग सबमिट करें',
    submitting: 'सबमिट हो रहा है...',
    back: 'पीछे',
    next: 'आगे बढ़ें',
    signOut: 'साइन आउट',
    retry: 'पुनः प्रयास करें',
    requiredField: 'आवश्यक',
  },
  auth: {
    title: 'खरीदार पोर्टल में साइन इन करें',
    subtitle: 'वन-टाइम सत्यापन कोड प्राप्त करने के लिए अपना मोबाइल नंबर दर्ज करें।',
    phoneLabel: 'मोबाइल नंबर (E.164)',
    phonePlaceholder: '+919876543210',
    phoneHint: 'देश कोड शामिल करें, जैसे भारत के लिए +91।',
    sendOtp: 'सत्यापन कोड भेजें',
    sendingOtp: 'कोड भेजा जा रहा है...',
    otpLabel: '6-अंकीय सत्यापन कोड',
    otpPlaceholder: '123456',
    verifyAndContinue: 'सत्यापित करें और आगे बढ़ें',
    verifying: 'सत्यापन हो रहा है...',
    changePhone: 'दूसरा नंबर उपयोग करें',
    otpSentBanner: 'सत्यापन कोड भेजा गया है। अपने संदेश (या डेव मोड में API कंसोल) जांचें।',
    devOtpHint: 'डेव मोड: [DEV OTP] कोड के लिए API टर्मिनल देखें।',
    signedInRedirecting: 'साइन इन सफल! खरीदार ऑनबोर्डिंग पर जा रहे हैं...',
  },
  onboarding: {
    title: 'खरीदार ऑनबोर्डिंग',
    subtitle: 'सत्यापित किसानों से सीधे खरीद शुरू करने के लिए अपनी प्रोफ़ाइल पूरी करें।',
    individualLabel: 'व्यक्तिगत खरीदार',
    organisationLabel: 'संस्था / व्यापार खरीदार',
    status: {
      NOT_STARTED: 'शुरू नहीं हुआ',
      DRAFT: 'ड्राफ्ट सहेजा गया',
      SUBMITTED: 'सबमिट किया गया',
      PENDING_VERIFICATION: 'सत्यापन लंबित',
      VERIFIED: 'सत्यापित',
      REJECTED: 'अस्वीकृत',
    },
    steps: {
      buyerType: 'खरीदार प्रकार',
      details: 'प्रोफ़ाइल विवरण',
      review: 'समीक्षा और सबमिट',
    },
    fields: {
      contactName: 'पूरा नाम',
      contactEmail: 'संपर्क ईमेल',
      operatingState: 'कार्यरत राज्य',
      operatingDistrict: 'कार्यरत जिला',
      preferredLocale: 'पसंदीदा भाषा',
      legalName: 'पंजीकृत कानूनी नाम',
      tradeName: 'व्यापार / ब्रांड नाम',
      organisationType: 'संस्था का प्रकार',
      contactPhone: 'संस्था फ़ोन नंबर',
      businessAddress: 'व्यावसायिक पता',
      registeredAddress: 'पंजीकृत पता',
    },
    reviewHeading: 'सबमिट करने से पहले अपने विवरण की समीक्षा करें',
    submittedNotice: 'आपकी ऑनबोर्डिंग सबमिट हो गई है। सत्यापन स्थिति अलग से प्रबंधित की जाती है।',
    draftSavedNotice: 'ड्राफ्ट सुरक्षित रूप से सहेजा गया।',
    profileUpdatedNotice: 'प्रोफ़ाइल प्राथमिकताएं अपडेट की गईं।',
  },
};

const DICTIONARIES: Partial<Record<SupportedLocale, AppMessages>> = {
  en,
  hi,
};

export function getMessages(locale?: string | null): AppMessages {
  const normalized = normalizeLocale(locale);
  return DICTIONARIES[normalized] ?? en;
}
