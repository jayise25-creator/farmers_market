'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { ChevronDown, ChevronUp, Presentation, RotateCcw } from 'lucide-react';
import { ApiClientError } from '@/lib/api/client';
import { type DemoPersonaKey, resetDemoData, switchDemoPersona } from '@/lib/api/demo';
import { setStoredTokens } from '@/lib/api/token-storage';

const ACTIVE_PERSONA_KEY = 'fm_demo_active_persona';
const COLLAPSED_KEY = 'fm_demo_bar_collapsed';
const FLASH_KEY = 'fm_demo_flash_notice';

const PERSONA_BUTTONS: Array<{
  persona: DemoPersonaKey;
  label: string;
  sublabel: string;
}> = [
  {
    persona: 'FARMER_VERIFIED',
    label: 'Basavaraj Patil (Farmer)',
    sublabel: 'Web + WhatsApp • Haveri',
  },
  {
    persona: 'BUYER_VERIFIED',
    label: 'Punjab Agro (Verified Buyer)',
    sublabel: 'Eligible • Ludhiana',
  },
  {
    persona: 'VERIFICATION_OFFICER',
    label: 'Anita Deshmukh (Inspector)',
    sublabel: 'Crop + KYC Queue',
  },
  {
    persona: 'BUYER_DRAFT',
    label: 'Ramesh Traders (Draft)',
    sublabel: 'Individual • Nashik',
  },
  {
    persona: 'BUYER_PENDING_KYC',
    label: 'Sahyadri Fresh (Pending KYC)',
    sublabel: 'Organisation • Bengaluru',
  },
];

const STAGE_PILLS = [
  {
    id: 'stage-login',
    label: '1. Buyer & Inspector Login',
    href: '/login',
    defaultPersona: null,
  },
  {
    id: 'stage-officer',
    label: '2. Human Inspector, KYC & Real WhatsApp',
    href: '/inspector',
    defaultPersona: 'VERIFICATION_OFFICER' as DemoPersonaKey,
  },
  {
    id: 'stage-buyer',
    label: '3. Verified Buyer Marketplace',
    href: '/buyer',
    defaultPersona: 'BUYER_VERIFIED' as DemoPersonaKey,
  },
  {
    id: 'stage-farmer',
    label: '4. Farmer WhatsApp Onboarding',
    href: '/farmer',
    defaultPersona: null,
  },
  {
    id: 'stage-whatsapp',
    label: '5. Demo Simulator',
    href: '/demo/whatsapp',
    defaultPersona: null,
  },
] as const;

export function DemoSwitcherBar() {
  const pathname = usePathname();
  const isDemoEnabled = process.env.NEXT_PUBLIC_DEMO_MODE !== 'false';

  const [mounted, setMounted] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(false);
  const [activePersona, setActivePersona] = React.useState<DemoPersonaKey | null>(null);
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setMounted(true);
    const syncSavedPersona = () => {
      try {
        const savedPersona = window.localStorage.getItem(ACTIVE_PERSONA_KEY) as DemoPersonaKey | null;
        if (savedPersona) setActivePersona(savedPersona);
      } catch {
        // Ignore storage failures
      }
    };

    try {
      syncSavedPersona();

      const savedCollapsed = window.localStorage.getItem(COLLAPSED_KEY) === 'true';
      setCollapsed(savedCollapsed);

      const flash = window.sessionStorage.getItem(FLASH_KEY);
      if (flash) {
        setNotice(flash);
        window.sessionStorage.removeItem(FLASH_KEY);
      }
    } catch {
      // Ignore storage failures
    }

    window.addEventListener('fm-demo-persona-changed', syncSavedPersona);
    return () => {
      window.removeEventListener('fm-demo-persona-changed', syncSavedPersona);
    };
  }, []);

  if (!isDemoEnabled || !mounted) {
    return null;
  }

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(COLLAPSED_KEY, String(next));
    } catch {
      // Ignore storage failures
    }
  }

  async function handleSwitch(persona: DemoPersonaKey, customRedirect?: string) {
    if (busyAction) return;
    setBusyAction(persona);
    setError(null);
    setNotice(null);

    try {
      const result = await switchDemoPersona(persona);
      setStoredTokens(result.tokens);
      setActivePersona(result.persona);
      try {
        window.localStorage.setItem(ACTIVE_PERSONA_KEY, result.persona);
        window.sessionStorage.setItem(FLASH_KEY, `Switched to ${result.displayName}`);
      } catch {
        // Ignore storage failures
      }
      window.location.assign(customRedirect ?? result.redirectPath);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to switch demo persona. Ensure API server is running.',
      );
      setBusyAction(null);
    }
  }

  async function handleStageClick(stage: (typeof STAGE_PILLS)[number]) {
    if (busyAction) return;

    if (!stage.defaultPersona) {
      window.location.assign(stage.href);
      return;
    }

    // Preserve submitted buyer persona when inspecting Buyer portal after officer review
    const preserveSubmittedBuyer =
      stage.href === '/buyer' &&
      (activePersona === 'BUYER_PENDING_KYC' ||
        activePersona === 'BUYER_MORE_INFO' ||
        activePersona === 'BUYER_VERIFIED');

    const targetPersona = preserveSubmittedBuyer ? activePersona : stage.defaultPersona;
    await handleSwitch(targetPersona, stage.href);
  }

  async function handleReset() {
    if (busyAction) return;
    setBusyAction('RESET');
    setError(null);
    setNotice(null);

    try {
      await resetDemoData();
      if (activePersona) {
        const refreshed = await switchDemoPersona(activePersona);
        setStoredTokens(refreshed.tokens);
      }
      try {
        window.sessionStorage.setItem(
          FLASH_KEY,
          'Demo database reset to clean initial presentation state.',
        );
      } catch {
        // Ignore storage failures
      }
      window.location.reload();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to reset demo database state.',
      );
      setBusyAction(null);
    }
  }

  return (
    <div
      data-testid="demo-switcher-bar"
      className="border-b border-[#2b6b46] bg-[#143d27] text-white"
    >
      <div className="mx-auto max-w-6xl px-4 py-2 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <span className="inline-flex items-center gap-1.5 rounded bg-white/15 px-2 py-0.5 font-semibold tracking-wide text-white">
              <Presentation className="h-3.5 w-3.5" aria-hidden="true" />
              PRESENTATION DEMO BAR
            </span>
            {activePersona ? (
              <span className="text-emerald-100" data-testid="demo-active-persona">
                Active Persona:{' '}
                <strong className="text-white">
                  {PERSONA_BUTTONS.find((b) => b.persona === activePersona)?.label ?? activePersona}
                </strong>
              </span>
            ) : (
              <span className="text-emerald-100/90">
                1-click stakeholder flow &amp; instant persona switching (zero OTP delay)
              </span>
            )}
            {notice ? (
              <span className="rounded bg-emerald-400/20 px-2 py-0.5 text-emerald-100">
                {notice}
              </span>
            ) : null}
            {error ? (
              <span className="rounded bg-red-500/30 px-2 py-0.5 text-red-100">{error}</span>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="demo-reset-button"
              disabled={busyAction !== null}
              onClick={() => void handleReset()}
              className="inline-flex items-center gap-1.5 rounded border border-amber-300/40 bg-amber-400/15 px-2.5 py-1 text-xs font-medium text-amber-100 transition-colors hover:bg-amber-400/25 disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw
                className={`h-3 w-3 ${busyAction === 'RESET' ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {busyAction === 'RESET' ? 'Resetting...' : 'Reset Demo Data'}
            </button>

            <button
              type="button"
              onClick={toggleCollapsed}
              data-testid="demo-toggle-collapse"
              className="inline-flex items-center gap-1 rounded border border-white/20 bg-white/10 px-2 py-1 text-xs font-medium text-white transition-colors hover:bg-white/20 cursor-pointer"
            >
              {collapsed ? (
                <>
                  Expand <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              ) : (
                <>
                  Hide <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </div>

        {/* 4 Presentation Flow Stage Pills */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {STAGE_PILLS.map((stage) => {
            const isActiveRoute =
              pathname === stage.href || Boolean(pathname?.startsWith(`${stage.href}/`));
            return (
              <button
                key={stage.id}
                type="button"
                data-testid={stage.id}
                disabled={busyAction !== null}
                onClick={() => void handleStageClick(stage)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  isActiveRoute
                    ? 'border-amber-300 bg-amber-300 text-[#143d27]'
                    : 'border-emerald-300/40 bg-[#1c5234] text-emerald-50 hover:bg-[#236541]'
                }`}
              >
                {stage.label}
              </button>
            );
          })}
        </div>

        {!collapsed ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2 pb-0.5">
            <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-emerald-200/80">
              Switch Persona:
            </span>
            {PERSONA_BUTTONS.map((btn) => {
              const isCurrent = activePersona === btn.persona;
              const isLoading = busyAction === btn.persona;
              return (
                <button
                  key={btn.persona}
                  type="button"
                  data-testid={`demo-switch-${btn.persona}`}
                  disabled={busyAction !== null}
                  onClick={() => void handleSwitch(btn.persona)}
                  className={`flex flex-col items-start rounded-md border px-2.5 py-1 text-left text-xs transition-colors cursor-pointer disabled:opacity-50 ${
                    isCurrent
                      ? 'border-emerald-300 bg-white text-[#143d27]'
                      : 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  <span className="font-semibold leading-tight">
                    {isLoading ? 'Switching...' : btn.label}
                  </span>
                  <span
                    className={`text-[10px] leading-tight ${
                      isCurrent ? 'text-[#2e6b4a]' : 'text-emerald-100/80'
                    }`}
                  >
                    {btn.sublabel}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}
