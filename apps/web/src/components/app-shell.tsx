'use client';

import * as React from 'react';
import Link from 'next/link';
import { Sprout } from 'lucide-react';
import { DemoSwitcherBar } from '@/components/demo-switcher-bar';
import { LocaleSwitcher, useLocale } from '@/lib/i18n/locale-context';
import type { SupportedLocale } from '@/lib/i18n/locales';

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
  const { messages } = useLocale();
  const containerWidth = wide ? 'max-w-7xl' : 'max-w-5xl';

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-[var(--primary)] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-[var(--primary-foreground)]"
      >
        Skip to main content
      </a>

      <DemoSwitcherBar />

      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--card)]/95 backdrop-blur-xs">
        <div className={`mx-auto flex ${containerWidth} items-center justify-between gap-3 px-4 py-3 sm:px-6`}>
          <Link href="/" className="flex items-center gap-2.5 text-left">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)]">
              <Sprout className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-sm font-semibold leading-tight text-[var(--foreground)] sm:text-base">
                {messages.brandName}
              </span>
              <span className="hidden text-xs text-[var(--muted-foreground)] sm:block">
                {messages.tagline}
              </span>
            </span>
          </Link>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
            <nav className="hidden items-center gap-1 md:flex" aria-label="Primary portals">
              <Link
                href="/buyer"
                className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--muted)]"
              >
                🏢 Buyer Marketplace
              </Link>
              <Link
                href="/inspector"
                className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--muted)]"
              >
                👩‍🔬 Inspector &amp; KYC
              </Link>
              <Link
                href="/farmer"
                className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
              >
                📲 Farmer WhatsApp
              </Link>
              <Link
                href="/login"
                className="rounded-md border border-[var(--border)] px-2.5 py-1 text-xs font-semibold text-[var(--primary)] hover:bg-[var(--muted)]"
              >
                Login
              </Link>
            </nav>
            <LocaleSwitcher onLocaleSync={onLocaleSync} />
            {rightSlot}
          </div>
        </div>
      </header>

      <main id="main-content" className={`mx-auto w-full ${containerWidth} flex-1 px-4 py-6 sm:px-6 sm:py-10`}>
        {children}
      </main>
    </div>
  );
}
