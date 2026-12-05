'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Building2,
  FileCheck2,
  LogIn,
  LogOut,
  Sprout,
  User,
  UserPlus,
} from 'lucide-react';
import { logout } from '@/lib/api/auth';
import { ApiClientError } from '@/lib/api/client';
import { type DemoPersonaKey, switchDemoPersona } from '@/lib/api/demo';
import { clearStoredTokens, getStoredTokens, setStoredTokens } from '@/lib/api/token-storage';
import { LocaleSwitcher, useLocale } from '@/lib/i18n/locale-context';
import type { SupportedLocale } from '@/lib/i18n/locales';

const BUYER_PERSONAS: Array<{
  persona: DemoPersonaKey;
  label: string;
  sublabel: string;
}> = [
  {
    persona: 'BUYER_VERIFIED',
    label: 'Punjab Agro (Verified)',
    sublabel: 'Eligible • Can Bid',
  },
  {
    persona: 'BUYER_DRAFT',
    label: 'Ramesh Traders (Draft)',
    sublabel: 'Onboarding Incomplete',
  },
  {
    persona: 'BUYER_PENDING_KYC',
    label: 'Sahyadri Fresh (KYC Pending)',
    sublabel: 'Browse Only Until Verified',
  },
];

const ACTIVE_PERSONA_KEY = 'fm_buyer_active_persona';

function BuyerQuickSwitcher({
  hasSession,
  onGuestMode,
}: {
  hasSession: boolean;
  onGuestMode: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isDemoEnabled = process.env.NEXT_PUBLIC_DEMO_MODE !== 'false';
  const [activePersona, setActivePersona] = React.useState<DemoPersonaKey | null>(null);
  const [busyPersona, setBusyPersona] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem(ACTIVE_PERSONA_KEY) as DemoPersonaKey | null;
      if (saved && hasSession) setActivePersona(saved);
      else if (!hasSession) setActivePersona(null);
    } catch {
      // Ignore storage failures
    }
  }, [hasSession]);

  if (!isDemoEnabled) return null;

  async function handleSwitch(persona: DemoPersonaKey) {
    setBusyPersona(persona);
    setError(null);
    try {
      const res = await switchDemoPersona(persona);
      setStoredTokens(res.tokens);
      try {
        window.localStorage.setItem(ACTIVE_PERSONA_KEY, persona);
        window.dispatchEvent(new Event('fm-demo-persona-changed'));
      } catch {
        // Ignore storage failures
      }
      setActivePersona(persona);
      if (pathname === '/login') {
        router.push('/');
        return;
      }
      window.location.reload();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to switch buyer account.',
      );
      setBusyPersona(null);
    }
  }

  return (
    <div className="border-b border-[#184a2e]/20 bg-[#184a2e] text-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-xs sm:px-6">
        <span className="font-medium text-emerald-100">
          Buyer Portal • Quick Preview Modes:
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={busyPersona !== null}
            onClick={onGuestMode}
            className={`rounded px-2.5 py-1 text-[11px] font-medium transition ${
              !hasSession
                ? 'bg-white text-[#14532d]'
                : 'bg-white/10 text-emerald-50 hover:bg-white/20'
            }`}
          >
            Guest / New Visitor
          </button>
          {BUYER_PERSONAS.map((item) => {
            const isActive = hasSession && activePersona === item.persona;
            return (
              <button
                key={item.persona}
                type="button"
                disabled={busyPersona !== null}
                onClick={() => void handleSwitch(item.persona)}
                className={`rounded px-2.5 py-1 text-[11px] font-medium transition ${
                  isActive
                    ? 'bg-white text-[#14532d]'
                    : 'bg-white/10 text-emerald-50 hover:bg-white/20'
                }`}
                title={item.sublabel}
              >
                {busyPersona === item.persona ? 'Switching...' : item.label}
              </button>
            );
          })}
        </div>
      </div>
      {error ? (
        <div className="mx-auto max-w-7xl px-4 pb-1.5 text-[11px] text-amber-200 sm:px-6">
          {error}
        </div>
      ) : null}
    </div>
  );
}

export function AppShell({
  children,
  onLocaleSync,
  rightSlot,
  wide = false,
}: {
  children: React.ReactNode;
  onLocaleSync?: (locale: SupportedLocale) => Promise<void> | void;
  rightSlot?: React.ReactNode;
  wide?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { messages } = useLocale();
  const containerWidth = wide ? 'max-w-7xl' : 'max-w-5xl';

  const [hasSession, setHasSession] = React.useState(false);

  React.useEffect(() => {
    const sync = () => setHasSession(Boolean(getStoredTokens()));
    sync();
    window.addEventListener('fm-demo-persona-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('fm-demo-persona-changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, [pathname]);

  function handleGuestReset() {
    clearStoredTokens();
    try {
      window.localStorage.removeItem(ACTIVE_PERSONA_KEY);
      window.dispatchEvent(new Event('fm-demo-persona-changed'));
    } catch {
      // Ignore
    }
    setHasSession(false);
    router.push('/');
    router.refresh();
  }

  async function handleSignOut() {
    await logout().catch(() => {
      clearStoredTokens();
    });
    try {
      window.localStorage.removeItem(ACTIVE_PERSONA_KEY);
      window.dispatchEvent(new Event('fm-demo-persona-changed'));
    } catch {
      // Ignore
    }
    setHasSession(false);
    router.push('/');
    router.refresh();
  }

  const navLinks = [
    { href: '/', label: 'Live Listings', icon: <Building2 className="h-3.5 w-3.5" /> },
    { href: '/onboarding', label: 'Onboarding', icon: <FileCheck2 className="h-3.5 w-3.5" /> },
    { href: '/onboarding/verification', label: 'KYC Status', icon: <FileCheck2 className="h-3.5 w-3.5" /> },
    { href: '/profile', label: 'Profile', icon: <User className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-[var(--primary)] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-[var(--primary-foreground)]"
      >
        Skip to main content
      </a>

      <BuyerQuickSwitcher hasSession={hasSession} onGuestMode={handleGuestReset} />

      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--card)]/95 backdrop-blur-xs">
        <div className={`mx-auto flex ${containerWidth} items-center justify-between gap-3 px-4 py-3 sm:px-6`}>
          <Link href="/" className="flex items-center gap-2.5 text-left">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)]">
              <Sprout className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-sm font-semibold leading-tight text-[var(--foreground)] sm:text-base">
                {messages.brandName} Exchange
              </span>
              <span className="hidden text-xs text-[var(--muted-foreground)] sm:block">
                Verified Harvest Sourcing &amp; Buyer Onboarding
              </span>
            </span>
          </Link>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <nav className="hidden items-center gap-1 md:flex" aria-label="Buyer navigation">
              {navLinks.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                      active
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)] font-semibold'
                        : 'text-[var(--foreground)] hover:bg-[var(--muted)]'
                    }`}
                  >
                    {item.icon}
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            {!hasSession ? (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/login?mode=register"
                  className="inline-flex items-center gap-1 rounded-md bg-[var(--primary)] px-2.5 py-1.5 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[#184a2e]"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  New User
                </Link>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2.5 py-1.5 text-xs font-semibold text-[var(--primary)] hover:bg-[var(--muted)]"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Login
                </Link>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2.5 py-1.5 text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--muted)]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            )}

            <LocaleSwitcher onLocaleSync={onLocaleSync} />
            {rightSlot}
          </div>
        </div>
      </header>

      <main id="main-content" className={`mx-auto w-full ${containerWidth} flex-1 px-4 py-6 sm:px-6 sm:py-8`}>
        {children}
      </main>
    </div>
  );
}
