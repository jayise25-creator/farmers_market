'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Building2, CheckCircle2, User } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Select } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { logout } from '@/lib/api/auth';
import {
  getBuyerOnboarding,
  saveIndividualDraft,
  saveOrganisationDraft,
  submitIndividualOnboarding,
  submitOrganisationOnboarding,
  updateBuyerProfile,
} from '@/lib/api/buyer-onboarding';
import { ApiClientError } from '@/lib/api/client';
import { ensureDemoSession } from '@/lib/api/demo';
import type { BuyerEligibilityStatus, BuyerOnboardingState, BuyerType } from '@/lib/api/types';
import { useLocale } from '@/lib/i18n/locale-context';
import { LOCALE_LABELS, normalizeLocale, SUPPORTED_LOCALES, type SupportedLocale } from '@/lib/i18n/locales';
import {
  computeResumeStep,
  validateIndividualStep2,
  validateOrganisationStep2,
  validateStep1,
} from '@/lib/onboarding-validation';

interface FormDraft {
  buyerType: BuyerType | null;
  contactName: string;
  contactEmail: string;
  preferredLocale: SupportedLocale;
  operatingState: string;
  operatingDistrict: string;
  legalName: string;
  tradeName: string;
  organisationType: string;
  orgContactEmail: string;
  contactPhone: string;
  businessAddress: string;
  registeredAddress: string;
}

function formatEligibilityBadge(
  status: BuyerEligibilityStatus,
): { variant: 'pendingVerification' | 'verified' | 'rejected' | 'notStarted'; label: string } {
  switch (status) {
    case 'ELIGIBLE':
      return { variant: 'verified', label: 'VERIFIED' };
    case 'INELIGIBLE':
    case 'SUSPENDED':
      return { variant: 'rejected', label: 'REJECTED' };
    default:
      return { variant: 'pendingVerification', label: 'PENDING_VERIFICATION' };
  }
}

export default function BuyerOnboardingWizardPage() {
  const router = useRouter();
  const { messages, setLocale } = useLocale();

  const [state, setState] = React.useState<BuyerOnboardingState | null>(null);
  const [step, setStep] = React.useState<1 | 2 | 3>(1);
  const [loading, setLoading] = React.useState(true);
  const [savingDraft, setSavingDraft] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [draftStatusMsg, setDraftStatusMsg] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [dirty, setDirty] = React.useState(false);

  const [form, setForm] = React.useState<FormDraft>({
    buyerType: null,
    contactName: '',
    contactEmail: '',
    preferredLocale: 'en',
    operatingState: '',
    operatingDistrict: '',
    legalName: '',
    tradeName: '',
    organisationType: '',
    orgContactEmail: '',
    contactPhone: '',
    businessAddress: '',
    registeredAddress: '',
  });

  const debounceTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const hydratedRef = React.useRef(false);

  const cancelPendingAutoSave = React.useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  const hydrateFromState = React.useCallback(
    (data: BuyerOnboardingState, updateStep: boolean) => {
      const bp = data.buyerProfile;
      const op = data.organisationProfile;
      const nextLocale = normalizeLocale(bp.preferredLocale);
      setState(data);
      setLocale(nextLocale);
      setForm({
        buyerType: bp.buyerType,
        contactName: bp.contactName ?? '',
        contactEmail: bp.contactEmail ?? '',
        preferredLocale: nextLocale,
        operatingState: op?.operatingState ?? bp.operatingState ?? '',
        operatingDistrict: op?.operatingDistrict ?? bp.operatingDistrict ?? '',
        legalName: op?.tradeName ?? '',
        tradeName: op?.tradeName ?? '',
        organisationType: op?.organisationType ?? '',
        orgContactEmail: op?.contactEmail ?? '',
        contactPhone: op?.contactPhone ?? '',
        businessAddress: op?.businessAddress ?? '',
        registeredAddress: op?.registeredAddress ?? '',
      });
      if (updateStep) {
        setStep(computeResumeStep(data));
      }
      hydratedRef.current = true;
      setDirty(false);
    },
    [setLocale],
  );

  React.useEffect(() => {
    let active = true;
    (async () => {
      try {
        const tokens = await ensureDemoSession('BUYER_DRAFT');
        if (!active) return;
        if (!tokens) {
          router.replace('/login');
          return;
        }
        try {
          const data = await getBuyerOnboarding();
          if (!active) return;
          hydrateFromState(data, true);
        } catch (err) {
          if (!active) return;
          if (err instanceof ApiClientError && err.status === 401) {
            const recovered = await ensureDemoSession('BUYER_DRAFT', true);
            if (!active) return;
            if (recovered) {
              const retried = await getBuyerOnboarding();
              if (!active) return;
              hydrateFromState(retried, true);
              return;
            }
            router.replace('/login');
            return;
          }
          setError(err instanceof ApiClientError ? err.message : 'Unable to load buyer onboarding.');
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof ApiClientError ? err.message : 'Unable to load buyer onboarding.');
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      cancelPendingAutoSave();
    };
  }, [cancelPendingAutoSave, hydrateFromState, router]);

  const persistDraft = React.useCallback(
    async (draft: FormDraft, currentState: BuyerOnboardingState | null): Promise<BuyerOnboardingState | null> => {
      if (!draft.buyerType) return null;
      if (currentState?.buyerProfile.onboardingStatus === 'SUBMITTED') return currentState;

      setSavingDraft(true);
      setError(null);
      try {
        let updated: BuyerOnboardingState;
        if (draft.buyerType === 'INDIVIDUAL') {
          updated = await saveIndividualDraft({
            ...(draft.contactName.trim() ? { contactName: draft.contactName.trim() } : {}),
            ...(draft.contactEmail.trim() ? { contactEmail: draft.contactEmail.trim() } : {}),
            ...(draft.operatingState.trim() ? { operatingState: draft.operatingState.trim() } : {}),
            ...(draft.operatingDistrict.trim() ? { operatingDistrict: draft.operatingDistrict.trim() } : {}),
            preferredLocale: draft.preferredLocale,
          });
        } else {
          const existingOrgId = currentState?.buyerProfile.organisationId ?? undefined;
          const resolvedLegalName = draft.legalName.trim() || draft.tradeName.trim();
          updated = await saveOrganisationDraft({
            ...(existingOrgId ? { organisationId: existingOrgId } : {}),
            ...(resolvedLegalName.length >= 2 ? { legalName: resolvedLegalName } : {}),
            ...(draft.tradeName.trim() ? { tradeName: draft.tradeName.trim() } : {}),
            ...(draft.organisationType.trim() ? { organisationType: draft.organisationType.trim() } : {}),
            ...(draft.orgContactEmail.trim() ? { contactEmail: draft.orgContactEmail.trim() } : {}),
            ...(draft.contactPhone.trim() ? { contactPhone: draft.contactPhone.trim() } : {}),
            ...(draft.businessAddress.trim() ? { businessAddress: draft.businessAddress.trim() } : {}),
            ...(draft.registeredAddress.trim() ? { registeredAddress: draft.registeredAddress.trim() } : {}),
            ...(draft.operatingState.trim() ? { operatingState: draft.operatingState.trim() } : {}),
            ...(draft.operatingDistrict.trim() ? { operatingDistrict: draft.operatingDistrict.trim() } : {}),
            ...(draft.contactName.trim() ? { contactName: draft.contactName.trim() } : {}),
            ...(draft.contactEmail.trim() ? { buyerContactEmail: draft.contactEmail.trim() } : {}),
            preferredLocale: draft.preferredLocale,
          });
        }
        setState(updated);
        setDirty(false);
        setDraftStatusMsg(messages.onboarding.draftSavedNotice);
        return updated;
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Unable to save draft.');
        return null;
      } finally {
        setSavingDraft(false);
      }
    },
    [messages.onboarding.draftSavedNotice],
  );

  // Debounced auto-save while editing Step 1 or Step 2
  React.useEffect(() => {
    if (!hydratedRef.current || !dirty || !form.buyerType) return;
    if (state?.buyerProfile.onboardingStatus === 'SUBMITTED') return;
    if (step === 3) return;

    cancelPendingAutoSave();
    debounceTimerRef.current = setTimeout(() => {
      void persistDraft(form, state);
    }, 800);

    return cancelPendingAutoSave;
  }, [cancelPendingAutoSave, dirty, form, persistDraft, state, step]);

  function updateField<K extends keyof FormDraft>(key: K, value: FormDraft[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setDraftStatusMsg(null);
    setDirty(true);
  }

  async function handleSaveDraftClick() {
    cancelPendingAutoSave();
    if (!form.buyerType) {
      setFieldErrors({ buyerType: 'Select Individual or Organisation buyer type first.' });
      return;
    }
    await persistDraft(form, state);
  }

  async function handleNextStep() {
    cancelPendingAutoSave();
    setError(null);

    if (step === 1) {
      const errors = validateStep1({
        buyerType: form.buyerType,
        contactName: form.contactName,
        contactEmail: form.contactEmail,
        preferredLocale: form.preferredLocale,
      });
      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors);
        return;
      }
      const saved = await persistDraft(form, state);
      if (saved) setStep(2);
      return;
    }

    if (step === 2) {
      const errors =
        form.buyerType === 'ORGANISATION'
          ? validateOrganisationStep2({
              tradeName: form.tradeName,
              organisationType: form.organisationType,
              contactEmail: form.orgContactEmail,
              contactPhone: form.contactPhone,
              businessAddress: form.businessAddress,
              registeredAddress: form.registeredAddress,
              operatingState: form.operatingState,
              operatingDistrict: form.operatingDistrict,
            })
          : validateIndividualStep2({
              operatingState: form.operatingState,
              operatingDistrict: form.operatingDistrict,
            });
      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors);
        return;
      }
      const saved = await persistDraft(form, state);
      if (saved) setStep(3);
    }
  }

  async function handleSubmit() {
    cancelPendingAutoSave();
    if (submitting || !form.buyerType) return;
    setError(null);
    setSubmitting(true);

    try {
      const saved = dirty ? await persistDraft(form, state) : state;
      if (!saved) {
        setSubmitting(false);
        return;
      }
      const submitted =
        form.buyerType === 'ORGANISATION'
          ? await submitOrganisationOnboarding()
          : await submitIndividualOnboarding();
      hydrateFromState(submitted, false);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to submit onboarding.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLocaleSync(next: SupportedLocale) {
    updateField('preferredLocale', next);
    if (!state) return;
    try {
      const updated = await updateBuyerProfile({ preferredLocale: next });
      setState({ ...state, buyerProfile: updated });
    } catch {
      // Preference will also be saved with next draft save
    }
  }

  async function handleSignOut() {
    cancelPendingAutoSave();
    await logout();
    router.replace('/login');
  }

  const headerActions = (
    <div className="flex items-center gap-2">
      <Link href="/profile/buyer">
        <Button variant="ghost" size="sm">
          Profile
        </Button>
      </Link>
      <Button variant="outline" size="sm" onClick={handleSignOut}>
        {messages.common.signOut}
      </Button>
    </div>
  );

  if (loading) {
    return (
      <AppShell rightSlot={headerActions}>
        <div className="mx-auto max-w-2xl space-y-4">
          <Card>
            <CardHeader>
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-72" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-1/2" />
            </CardContent>
          </Card>
        </div>
      </AppShell>
    );
  }

  if (state?.buyerProfile.onboardingStatus === 'SUBMITTED') {
    const eligibility = formatEligibilityBadge(state.buyerProfile.eligibilityStatus);
    return (
      <AppShell onLocaleSync={handleLocaleSync} rightSlot={headerActions}>
        <div className="mx-auto max-w-2xl space-y-6" data-testid="onboarding-submitted-view">
          <Alert variant="success">
            <AlertTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {messages.onboarding.status.SUBMITTED}
            </AlertTitle>
            <AlertDescription>{messages.onboarding.submittedNotice}</AlertDescription>
          </Alert>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>{messages.onboarding.title}</CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="submitted" data-testid="onboarding-status-badge">
                    {state.buyerProfile.onboardingStatus}
                  </Badge>
                  <Badge variant={eligibility.variant} data-testid="eligibility-status-badge">
                    {messages.onboarding.status[eligibility.label as keyof typeof messages.onboarding.status]}
                  </Badge>
                </div>
              </div>
              <CardDescription>
                Submitted at:{' '}
                <span data-testid="submitted-at" className="font-medium text-[var(--foreground)]">
                  {state.buyerProfile.submittedAt
                    ? new Date(state.buyerProfile.submittedAt).toLocaleString()
                    : '—'}
                </span>
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <span className="text-xs text-[var(--muted-foreground)]">Buyer type</span>
                  <p className="font-medium">{state.buyerProfile.buyerType}</p>
                </div>
                <div>
                  <span className="text-xs text-[var(--muted-foreground)]">
                    {messages.onboarding.fields.contactName}
                  </span>
                  <p className="font-medium">{state.buyerProfile.contactName}</p>
                </div>
                <div>
                  <span className="text-xs text-[var(--muted-foreground)]">
                    {messages.onboarding.fields.contactEmail}
                  </span>
                  <p className="font-medium">{state.buyerProfile.contactEmail}</p>
                </div>
                <div>
                  <span className="text-xs text-[var(--muted-foreground)]">Location</span>
                  <p className="font-medium">
                    {state.buyerProfile.operatingDistrict}, {state.buyerProfile.operatingState}
                  </p>
                </div>
              </div>

              {state.organisationProfile ? (
                <>
                  <Separator />
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <span className="text-xs text-[var(--muted-foreground)]">
                        {messages.onboarding.fields.tradeName}
                      </span>
                      <p className="font-medium" data-testid="submitted-org-tradeName">
                        {state.organisationProfile.tradeName}
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-[var(--muted-foreground)]">
                        {messages.onboarding.fields.organisationType}
                      </span>
                      <p className="font-medium">{state.organisationProfile.organisationType}</p>
                    </div>
                    <div>
                      <span className="text-xs text-[var(--muted-foreground)]">
                        {messages.onboarding.fields.businessAddress}
                      </span>
                      <p className="font-medium">{state.organisationProfile.businessAddress}</p>
                    </div>
                    <div>
                      <span className="text-xs text-[var(--muted-foreground)]">
                        {messages.onboarding.fields.registeredAddress}
                      </span>
                      <p className="font-medium">{state.organisationProfile.registeredAddress}</p>
                    </div>
                  </div>
                </>
              ) : null}
            </CardContent>
            <CardFooter className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[var(--muted-foreground)]">
                Onboarding drafts are locked after submission. Upload KYC documents to complete verification.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Link href="/onboarding/buyer/verification" data-testid="go-to-verification">
                  <Button>Upload KYC &amp; Track Verification</Button>
                </Link>
                <Link href="/profile/buyer" data-testid="go-to-profile">
                  <Button variant="outline">Manage Buyer Profile</Button>
                </Link>
              </div>
            </CardFooter>
          </Card>
        </div>
      </AppShell>
    );
  }

  const statusVariant = state?.buyerProfile.onboardingStatus === 'DRAFT' ? 'draft' : 'notStarted';
  const progressValue = step === 1 ? 33 : step === 2 ? 66 : 100;

  return (
    <AppShell onLocaleSync={handleLocaleSync} rightSlot={headerActions}>
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">{messages.onboarding.title}</h1>
              <p className="text-sm text-[var(--muted-foreground)]">{messages.onboarding.subtitle}</p>
            </div>
            {state ? (
              <Badge variant={statusVariant} data-testid="onboarding-status-badge">
                {state.buyerProfile.onboardingStatus}
              </Badge>
            ) : null}
          </div>

          <Progress value={progressValue} aria-label="Onboarding progress" />

          <nav aria-label="Onboarding steps" className="grid grid-cols-3 gap-2 text-xs sm:text-sm">
            {[
              { num: 1 as const, label: messages.onboarding.steps.buyerType },
              { num: 2 as const, label: messages.onboarding.steps.details },
              { num: 3 as const, label: messages.onboarding.steps.review },
            ].map((item) => (
              <button
                key={item.num}
                type="button"
                data-testid={`step-${item.num}`}
                disabled={item.num > step && !form.buyerType}
                onClick={() => {
                  if (item.num <= step) setStep(item.num);
                }}
                className={`rounded-md border px-3 py-2 text-left transition-colors ${
                  step === item.num
                    ? 'border-[var(--primary)] bg-[var(--accent)] font-semibold text-[var(--accent-foreground)]'
                    : item.num < step
                      ? 'border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] cursor-pointer'
                      : 'border-[var(--border)] bg-[var(--muted)] text-[var(--muted-foreground)]'
                }`}
              >
                <span className="block text-[11px] uppercase tracking-wide opacity-75">
                  Step {item.num}
                </span>
                <span className="block truncate">{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        {error ? (
          <Alert variant="destructive" data-testid="onboarding-error">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {draftStatusMsg ? (
          <Alert variant="success" data-testid="draft-save-status">
            <AlertDescription>{draftStatusMsg}</AlertDescription>
          </Alert>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>
              {step === 1
                ? messages.onboarding.steps.buyerType
                : step === 2
                  ? messages.onboarding.steps.details
                  : messages.onboarding.steps.review}
            </CardTitle>
            <CardDescription>
              {step === 1
                ? 'Choose your buyer account mode and primary contact details.'
                : step === 2
                  ? form.buyerType === 'ORGANISATION'
                    ? 'Provide your organisation details and operating region.'
                    : 'Provide the state and district where you operate.'
                  : messages.onboarding.reviewHeading}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            {step === 1 ? (
              <>
                <div className="space-y-2">
                  <Label>Buyer Type</Label>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      data-testid="buyer-type-INDIVIDUAL"
                      onClick={() => updateField('buyerType', 'INDIVIDUAL')}
                      className={`flex items-start gap-3 rounded-lg border p-4 text-left transition-colors cursor-pointer ${
                        form.buyerType === 'INDIVIDUAL'
                          ? 'border-[var(--primary)] bg-[var(--accent)]'
                          : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted)]'
                      }`}
                    >
                      <User className="mt-0.5 h-5 w-5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
                      <div>
                        <span className="block text-sm font-semibold">
                          {messages.onboarding.individualLabel}
                        </span>
                        <span className="block text-xs text-[var(--muted-foreground)]">
                          Independent trader or direct buyer
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      data-testid="buyer-type-ORGANISATION"
                      onClick={() => updateField('buyerType', 'ORGANISATION')}
                      className={`flex items-start gap-3 rounded-lg border p-4 text-left transition-colors cursor-pointer ${
                        form.buyerType === 'ORGANISATION'
                          ? 'border-[var(--primary)] bg-[var(--accent)]'
                          : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted)]'
                      }`}
                    >
                      <Building2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
                      <div>
                        <span className="block text-sm font-semibold">
                          {messages.onboarding.organisationLabel}
                        </span>
                        <span className="block text-xs text-[var(--muted-foreground)]">
                          FPO, mill, processor, or agribusiness
                        </span>
                      </div>
                    </button>
                  </div>
                  {fieldErrors.buyerType ? (
                    <p className="text-xs text-[var(--destructive)]">{fieldErrors.buyerType}</p>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="contactName">{messages.onboarding.fields.contactName}</Label>
                    <Input
                      id="contactName"
                      data-testid="input-contactName"
                      value={form.contactName}
                      onChange={(e) => updateField('contactName', e.target.value)}
                      placeholder="Asha Devi"
                    />
                    {fieldErrors.contactName ? (
                      <p className="text-xs text-[var(--destructive)]">{fieldErrors.contactName}</p>
                    ) : null}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="contactEmail">{messages.onboarding.fields.contactEmail}</Label>
                    <Input
                      id="contactEmail"
                      type="email"
                      data-testid="input-contactEmail"
                      value={form.contactEmail}
                      onChange={(e) => updateField('contactEmail', e.target.value)}
                      placeholder="asha@example.com"
                    />
                    {fieldErrors.contactEmail ? (
                      <p className="text-xs text-[var(--destructive)]">{fieldErrors.contactEmail}</p>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="preferredLocale">{messages.onboarding.fields.preferredLocale}</Label>
                  <Select
                    id="preferredLocale"
                    data-testid="select-preferredLocale"
                    value={form.preferredLocale}
                    onChange={(e) => {
                      const next = normalizeLocale(e.target.value);
                      updateField('preferredLocale', next);
                      setLocale(next);
                    }}
                  >
                    {SUPPORTED_LOCALES.map((code) => (
                      <option key={code} value={code}>
                        {LOCALE_LABELS[code]}
                      </option>
                    ))}
                  </Select>
                  {fieldErrors.preferredLocale ? (
                    <p className="text-xs text-[var(--destructive)]">{fieldErrors.preferredLocale}</p>
                  ) : null}
                </div>
              </>
            ) : null}

            {step === 2 ? (
              <>
                {form.buyerType === 'ORGANISATION' ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="legalName">{messages.onboarding.fields.legalName}</Label>
                      <Input
                        id="legalName"
                        data-testid="input-legalName"
                        value={form.legalName}
                        onChange={(e) => updateField('legalName', e.target.value)}
                        placeholder="Deccan Agro Buyers Pvt Ltd"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="tradeName">{messages.onboarding.fields.tradeName}</Label>
                      <Input
                        id="tradeName"
                        data-testid="input-tradeName"
                        value={form.tradeName}
                        onChange={(e) => updateField('tradeName', e.target.value)}
                        placeholder="Deccan Agro"
                      />
                      {fieldErrors.tradeName ? (
                        <p className="text-xs text-[var(--destructive)]">{fieldErrors.tradeName}</p>
                      ) : null}
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="organisationType">
                        {messages.onboarding.fields.organisationType}
                      </Label>
                      <Input
                        id="organisationType"
                        data-testid="input-organisationType"
                        value={form.organisationType}
                        onChange={(e) => updateField('organisationType', e.target.value)}
                        placeholder="PRIVATE_LIMITED"
                      />
                      {fieldErrors.organisationType ? (
                        <p className="text-xs text-[var(--destructive)]">
                          {fieldErrors.organisationType}
                        </p>
                      ) : null}
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="orgContactEmail">Organisation Email</Label>
                      <Input
                        id="orgContactEmail"
                        type="email"
                        data-testid="input-orgContactEmail"
                        value={form.orgContactEmail}
                        onChange={(e) => updateField('orgContactEmail', e.target.value)}
                        placeholder="ops@deccanagro.example"
                      />
                      {fieldErrors.orgContactEmail ? (
                        <p className="text-xs text-[var(--destructive)]">
                          {fieldErrors.orgContactEmail}
                        </p>
                      ) : null}
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="contactPhone">{messages.onboarding.fields.contactPhone}</Label>
                      <Input
                        id="contactPhone"
                        type="tel"
                        data-testid="input-contactPhone"
                        value={form.contactPhone}
                        onChange={(e) => updateField('contactPhone', e.target.value)}
                        placeholder="+919800000010"
                      />
                      {fieldErrors.contactPhone ? (
                        <p className="text-xs text-[var(--destructive)]">{fieldErrors.contactPhone}</p>
                      ) : null}
                    </div>

                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="businessAddress">
                        {messages.onboarding.fields.businessAddress}
                      </Label>
                      <Input
                        id="businessAddress"
                        data-testid="input-businessAddress"
                        value={form.businessAddress}
                        onChange={(e) => updateField('businessAddress', e.target.value)}
                        placeholder="12 Market Yard, Pune"
                      />
                      {fieldErrors.businessAddress ? (
                        <p className="text-xs text-[var(--destructive)]">
                          {fieldErrors.businessAddress}
                        </p>
                      ) : null}
                    </div>

                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="registeredAddress">
                        {messages.onboarding.fields.registeredAddress}
                      </Label>
                      <Input
                        id="registeredAddress"
                        data-testid="input-registeredAddress"
                        value={form.registeredAddress}
                        onChange={(e) => updateField('registeredAddress', e.target.value)}
                        placeholder="12 Market Yard, Pune"
                      />
                      {fieldErrors.registeredAddress ? (
                        <p className="text-xs text-[var(--destructive)]">
                          {fieldErrors.registeredAddress}
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="operatingState">
                      {messages.onboarding.fields.operatingState}
                    </Label>
                    <Input
                      id="operatingState"
                      data-testid="input-operatingState"
                      value={form.operatingState}
                      onChange={(e) => updateField('operatingState', e.target.value)}
                      placeholder="Karnataka"
                    />
                    {fieldErrors.operatingState ? (
                      <p className="text-xs text-[var(--destructive)]">
                        {fieldErrors.operatingState}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="operatingDistrict">
                      {messages.onboarding.fields.operatingDistrict}
                    </Label>
                    <Input
                      id="operatingDistrict"
                      data-testid="input-operatingDistrict"
                      value={form.operatingDistrict}
                      onChange={(e) => updateField('operatingDistrict', e.target.value)}
                      placeholder="Mysuru"
                    />
                    {fieldErrors.operatingDistrict ? (
                      <p className="text-xs text-[var(--destructive)]">
                        {fieldErrors.operatingDistrict}
                      </p>
                    ) : null}
                  </div>
                </div>
              </>
            ) : null}

            {step === 3 ? (
              <div className="space-y-4 text-sm">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold">Buyer & Contact Details</h3>
                  <Button
                    variant="ghost"
                    size="sm"
                    data-testid="edit-step-1"
                    onClick={() => setStep(1)}
                  >
                    Edit
                  </Button>
                </div>
                <div className="grid grid-cols-1 gap-3 rounded-md bg-[var(--muted)] p-4 sm:grid-cols-2">
                  <div>
                    <span className="text-xs text-[var(--muted-foreground)]">Buyer type</span>
                    <p className="font-medium">{form.buyerType}</p>
                  </div>
                  <div>
                    <span className="text-xs text-[var(--muted-foreground)]">
                      {messages.onboarding.fields.contactName}
                    </span>
                    <p className="font-medium">{form.contactName}</p>
                  </div>
                  <div>
                    <span className="text-xs text-[var(--muted-foreground)]">
                      {messages.onboarding.fields.contactEmail}
                    </span>
                    <p className="font-medium">{form.contactEmail}</p>
                  </div>
                  <div>
                    <span className="text-xs text-[var(--muted-foreground)]">
                      {messages.onboarding.fields.preferredLocale}
                    </span>
                    <p className="font-medium">{LOCALE_LABELS[form.preferredLocale]}</p>
                  </div>
                </div>

                <Separator />

                <div className="flex items-center justify-between">
                  <h3 className="font-semibold">
                    {form.buyerType === 'ORGANISATION'
                      ? 'Organisation & Operating Region'
                      : 'Operating Region'}
                  </h3>
                  <Button
                    variant="ghost"
                    size="sm"
                    data-testid="edit-step-2"
                    onClick={() => setStep(2)}
                  >
                    Edit
                  </Button>
                </div>
                <div className="grid grid-cols-1 gap-3 rounded-md bg-[var(--muted)] p-4 sm:grid-cols-2">
                  {form.buyerType === 'ORGANISATION' ? (
                    <>
                      <div>
                        <span className="text-xs text-[var(--muted-foreground)]">
                          {messages.onboarding.fields.tradeName}
                        </span>
                        <p className="font-medium">{form.tradeName}</p>
                      </div>
                      <div>
                        <span className="text-xs text-[var(--muted-foreground)]">
                          {messages.onboarding.fields.organisationType}
                        </span>
                        <p className="font-medium">{form.organisationType}</p>
                      </div>
                      <div>
                        <span className="text-xs text-[var(--muted-foreground)]">
                          Organisation Email
                        </span>
                        <p className="font-medium">{form.orgContactEmail}</p>
                      </div>
                      <div>
                        <span className="text-xs text-[var(--muted-foreground)]">
                          {messages.onboarding.fields.contactPhone}
                        </span>
                        <p className="font-medium">{form.contactPhone}</p>
                      </div>
                      <div className="sm:col-span-2">
                        <span className="text-xs text-[var(--muted-foreground)]">
                          {messages.onboarding.fields.businessAddress}
                        </span>
                        <p className="font-medium">{form.businessAddress}</p>
                      </div>
                      <div className="sm:col-span-2">
                        <span className="text-xs text-[var(--muted-foreground)]">
                          {messages.onboarding.fields.registeredAddress}
                        </span>
                        <p className="font-medium">{form.registeredAddress}</p>
                      </div>
                    </>
                  ) : null}
                  <div>
                    <span className="text-xs text-[var(--muted-foreground)]">
                      {messages.onboarding.fields.operatingState}
                    </span>
                    <p className="font-medium">{form.operatingState}</p>
                  </div>
                  <div>
                    <span className="text-xs text-[var(--muted-foreground)]">
                      {messages.onboarding.fields.operatingDistrict}
                    </span>
                    <p className="font-medium">{form.operatingDistrict}</p>
                  </div>
                </div>
              </div>
            ) : null}
          </CardContent>

          <CardFooter className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {step > 1 ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={savingDraft || submitting}
                  onClick={() => setStep((prev) => (prev === 3 ? 2 : 1))}
                >
                  {messages.common.back}
                </Button>
              ) : null}
              {step < 3 ? (
                <Button
                  type="button"
                  variant="secondary"
                  data-testid="save-draft-button"
                  disabled={savingDraft || submitting}
                  onClick={handleSaveDraftClick}
                >
                  {savingDraft ? messages.common.saving : messages.common.saveDraft}
                </Button>
              ) : null}
            </div>

            {step < 3 ? (
              <Button
                type="button"
                data-testid="next-step-button"
                disabled={savingDraft || submitting}
                onClick={handleNextStep}
              >
                {messages.common.next}
              </Button>
            ) : (
              <Button
                type="button"
                data-testid="submit-onboarding-button"
                disabled={submitting || savingDraft}
                onClick={handleSubmit}
              >
                {submitting ? messages.common.submitting : messages.common.submit}
              </Button>
            )}
          </CardFooter>
        </Card>
      </div>
    </AppShell>
  );
}
