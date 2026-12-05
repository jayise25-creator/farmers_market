'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  FileCheck2,
  LayoutDashboard,
  LogIn,
  MessageSquare,
  ShieldCheck,
  SlidersHorizontal,
  Sprout,
} from 'lucide-react';
import { ensureDemoSession } from '@/lib/api/demo';
import { clearStoredTokens, getStoredTokens } from '@/lib/api/token-storage';
import { LocaleSwitcher, useLocale } from '@/lib/i18n/locale-context';
import type { SupportedLocale } from '@/lib/i18n/locales';

function AdminSessionBar() {
  const isDemoEnabled = process.env.NEXT_PUBLIC_DEMO_MODE !== 'false';
  const [hasSession, setHasSession] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    setHasSession(Boolean(getStoredTokens()));
    const sync = () => setHasSession(Boolean(getStoredTokens()));
    window.addEventListener('fm-demo-persona-changed', sync);
    return () => window.removeEventListener('fm-demo-persona-changed', sync);
  }, []);

  if (!isDemoEnabled) return null;

  async function handleQuickOperatorSession() {
    setBusy(true);
    try {
      await ensureDemoSession('VERIFICATION_OFFICER', true);
      setHasSession(true);
      window.location.reload();
    } finally {
      setBusy(false);
    }
  }

  function handleClear() {
    clearStoredTokens();
    setHasSession(false);
    window.location.reload();
  }

  return (
    <div className="border-b border-[#184a2e]/20 bg-[#184a2e] text-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-xs sm:px-6">
        <span className="font-medium text-emerald-100">
          Human Inspector &amp; Platform Admin Console • Full Marketplace Governance
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleQuickOperatorSession()}
            className="rounded bg-white px-2.5 py-1 text-[11px] font-semibold text-[#14532d] hover:bg-emerald-50"
          >
            {busy
              ? 'Connecting...'
              : hasSession
                ? 'Active: Anita Deshmukh (Inspector + Admin)'
                : 'Quick Enter as Inspector & Platform Admin'}
          </button>
          {hasSession ? (
            <button
              type="button"
              onClick={handleClear}
              className="rounded border border-white/30 px-2 py-1 text-[11px] text-emerald-50 hover:bg-white/10"
            >
              Sign Out
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function AppShell({
  children,
  onLocaleSync,
  rightSlot,
  wide = true,
}: {
  children: React.ReactNode;
  onLocaleSync?: (locale: SupportedLocale) => Promise<void> | void;
  rightSlot?: React.ReactNode;
  wide?: boolean;
}) {
  const pathname = usePathname();
  const { messages } = useLocale();
  const containerWidth = wide ? 'max-w-7xl' : 'max-w-5xl';

  const navItems = [
    { href: '/', label: 'Dashboard', icon: <LayoutDashboard className="h-3.5 w-3.5" /> },
    { href: '/chats', label: 'All Chats', icon: <MessageSquare className="h-3.5 w-3.5" /> },
    { href: '/inspector', label: 'Crop Inspector', icon: <Sprout className="h-3.5 w-3.5" /> },
    { href: '/verification', label: 'KYC & Support', icon: <FileCheck2 className="h-3.5 w-3.5" /> },
    { href: '/controls', label: 'Admin Controls', icon: <SlidersHorizontal className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-[var(--primary)] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-[var(--primary-foreground)]"
      >
        Skip to main content
      </a>

      <AdminSessionBar />

      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--card)]/95 backdrop-blur-xs">
        <div className={`mx-auto flex ${containerWidth} items-center justify-between gap-3 px-4 py-3 sm:px-6`}>
          <Link href="/" className="flex items-center gap-2.5 text-left">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-sm font-semibold leading-tight text-[var(--foreground)] sm:text-base">
                {messages.brandName} — Inspector &amp; Admin
              </span>
              <span className="hidden text-xs text-[var(--muted-foreground)] sm:block">
                Platform Control Center, All Chats &amp; Human Quality Inspection
              </span>
            </span>
          </Link>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <nav className="hidden items-center gap-1 lg:flex" aria-label="Admin & Inspector navigation">
              {navItems.map((item) => {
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
              <Link
                href="/login"
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2.5 py-1 text-xs font-semibold text-[var(--primary)] hover:bg-[var(--muted)]"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In
              </Link>
            </nav>
            <LocaleSwitcher onLocaleSync={onLocaleSync} />
            {rightSlot}
          </div>
        </div>

        <nav
          className={`mx-auto flex ${containerWidth} flex-wrap gap-1 border-t border-[var(--border)] px-4 py-1.5 lg:hidden`}
          aria-label="Mobile navigation"
        >
          {navItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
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
      </header>

      <main id="main-content" className={`mx-auto w-full ${containerWidth} flex-1 px-4 py-6 sm:px-6 sm:py-8`}>
        {children}
      </main>
    </div>
  );
}
