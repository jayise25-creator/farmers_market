'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowRight,
  Building2,
  CheckCircle2,
  FileCheck2,
  IndianRupee,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sprout,
  Users,
} from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api/client';
import { clearStoredTokens, getStoredTokens } from '@/lib/api/token-storage';
import {
  type AdminChatsResponse,
  type AdminOverviewResponse,
  getAdminChats,
  getAdminOverview,
} from '@/lib/admin-api';

export default function AdminDashboardPage() {
  const router = useRouter();
  const [overview, setOverview] = React.useState<AdminOverviewResponse | null>(null);
  const [chatsData, setChatsData] = React.useState<AdminChatsResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const loadDashboard = React.useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setError(null);
    try {
      if (!getStoredTokens()) {
        router.replace('/login');
        return;
      }
      const [ov, ch] = await Promise.all([
        getAdminOverview(),
        getAdminChats({ filter: 'ALL' }),
      ]);
      setOverview(ov);
      setChatsData(ch);
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
        clearStoredTokens();
        router.replace('/login');
        return;
      }
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load Admin Dashboard. Sign in as Verification Officer or Platform Administrator.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router]);

  React.useEffect(() => {
    void loadDashboard(false);
  }, [loadDashboard]);

  const rightSlot = (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={refreshing}
      onClick={() => void loadDashboard(true)}
    >
      <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
      Refresh
    </Button>
  );

  return (
    <AppShell wide rightSlot={rightSlot}>
      <div className="space-y-6">
        {/* Hero Overview Banner */}
        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="verified">PLATFORM COMMAND CENTER</Badge>
              {overview ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge
                    variant={overview.whatsappStatus.configured ? 'verified' : 'pendingVerification'}
                  >
                    {overview.whatsappStatus.configured
                      ? `🟢 WhatsApp Connected (${overview.whatsappStatus.displayPhoneNumber ?? 'Active'})`
                      : '⚙️ WhatsApp Keys Pending'}
                  </Badge>
                  <Badge
                    variant={overview.whatsappStatus.geminiConfigured ? 'verified' : 'draft'}
                  >
                    {overview.whatsappStatus.geminiConfigured
                      ? '✨ Gemini AI Connected'
                      : '✨ Gemini Heuristic Fallback'}
                  </Badge>
                </div>
              ) : null}
            </div>
            <CardTitle className="mt-2 flex items-center gap-2 text-2xl">
              <ShieldCheck className="h-6 w-6 text-[var(--primary)]" />
              Admin &amp; Human Inspector Operations Dashboard
            </CardTitle>
            <CardDescription className="text-sm">
              Real-time overview across all WhatsApp farmer chats, onboarding verification queues, customer support callbacks, crop inspections, buyer eligibility, and settled orders.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2.5">
            <Link href="/chats">
              <Button size="sm">
                <MessageSquare className="mr-1.5 h-4 w-4" />
                Open All Chats ({chatsData?.total ?? 0})
              </Button>
            </Link>
            <Link href="/inspector">
              <Button size="sm" variant="outline">
                <Sprout className="mr-1.5 h-4 w-4" />
                Crop Media Queue ({overview?.kpis.pendingCropReviews ?? 0})
              </Button>
            </Link>
            <Link href="/verification">
              <Button size="sm" variant="outline">
                <FileCheck2 className="mr-1.5 h-4 w-4" />
                KYC &amp; Support ({(overview?.kpis.pendingKycCount ?? 0) + (overview?.kpis.supportCallbacksPending ?? 0)})
              </Button>
            </Link>
            <Link href="/controls">
              <Button size="sm" variant="secondary">
                <SlidersHorizontal className="mr-1.5 h-4 w-4" />
                User &amp; Marketplace Controls
              </Button>
            </Link>
          </CardContent>
        </Card>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {loading || !overview ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-28 rounded-xl" />
            <Skeleton className="h-28 rounded-xl" />
            <Skeleton className="h-28 rounded-xl" />
            <Skeleton className="h-28 rounded-xl" />
          </div>
        ) : (
          <>
            {/* KPI Grid */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center justify-between text-xs">
                    <span>Platform Accounts</span>
                    <Users className="h-4 w-4 text-[var(--primary)]" />
                  </CardDescription>
                  <CardTitle className="text-2xl">{overview.kpis.totalUsers}</CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-[var(--muted-foreground)]">
                  {overview.kpis.activeFarmers} Farmers • {overview.kpis.verifiedBuyers} Verified Buyers
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center justify-between text-xs">
                    <span>Chats Across All Numbers</span>
                    <MessageSquare className="h-4 w-4 text-[var(--primary)]" />
                  </CardDescription>
                  <CardTitle className="text-2xl">{overview.kpis.totalConversations}</CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-[var(--muted-foreground)]">
                  {overview.kpis.totalMessages} logged WhatsApp messages
                </CardContent>
              </Card>

              <Card className="border-amber-300">
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center justify-between text-xs">
                    <span>Pending Inspector Reviews</span>
                    <Activity className="h-4 w-4 text-amber-700" />
                  </CardDescription>
                  <CardTitle className="text-2xl">
                    {overview.kpis.pendingCropReviews + overview.kpis.pendingKycCount}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-[var(--muted-foreground)]">
                  {overview.kpis.pendingCropReviews} Crop Media • {overview.kpis.pendingKycCount} KYC •{' '}
                  <span className="font-semibold text-amber-800">
                    {overview.kpis.supportCallbacksPending} Support Calls
                  </span>
                </CardContent>
              </Card>

              <Card className="border-emerald-300">
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center justify-between text-xs">
                    <span>Settled Order Volume</span>
                    <IndianRupee className="h-4 w-4 text-emerald-700" />
                  </CardDescription>
                  <CardTitle className="text-2xl">
                    ₹{overview.kpis.totalGrossVolumeInr.toLocaleString('en-IN')}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-[var(--muted-foreground)]">
                  {overview.kpis.lockedOrders} Locked Orders • {overview.kpis.liveLots} Live Lots
                </CardContent>
              </Card>
            </div>

            {/* Split View: Active Chats Preview + Marketplace Lots & Orders */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <Card className="lg:col-span-6">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <MessageSquare className="h-4 w-4 text-[var(--primary)]" />
                      Recent Chats Across Farmers ({chatsData?.total ?? 0})
                    </CardTitle>
                    <Link href="/chats">
                      <Button variant="ghost" size="sm" className="h-7 text-xs">
                        View All <ArrowRight className="ml-1 h-3 w-3" />
                      </Button>
                    </Link>
                  </div>
                  <CardDescription className="text-xs">
                    Live cross-chat monitor showing current onboarding / listing / support step for every phone.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  {(chatsData?.chats ?? []).slice(0, 6).map((chat) => {
                    const lastMsg = chat.messages[chat.messages.length - 1];
                    return (
                      <Link
                        key={chat.id}
                        href={`/chats?phone=${encodeURIComponent(chat.phoneNumber)}`}
                        className="block rounded-lg border border-[var(--border)] bg-[var(--card)] p-3 transition hover:border-[var(--primary)]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--foreground)]">
                            {chat.farmerName} ({chat.phoneNumber})
                          </span>
                          <div className="flex items-center gap-1.5">
                            {chat.hasPendingSupport ? (
                              <Badge variant="rejected">
                                <PhoneCall className="mr-1 h-3 w-3" />
                                Support
                              </Badge>
                            ) : null}
                            <Badge variant="draft">{chat.currentStep}</Badge>
                            <Badge variant="notStarted">{chat.preferredLocale.toUpperCase()}</Badge>
                          </div>
                        </div>
                        <p className="mt-1 line-clamp-1 text-[11px] text-[var(--muted-foreground)]">
                          {lastMsg ? lastMsg.text : 'No messages yet'}
                        </p>
                      </Link>
                    );
                  })}
                </CardContent>
              </Card>

              <Card className="lg:col-span-6">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Building2 className="h-4 w-4 text-[var(--primary)]" />
                      Latest Crop Lots &amp; Orders ({overview.listings.length})
                    </CardTitle>
                    <Link href="/controls">
                      <Button variant="ghost" size="sm" className="h-7 text-xs">
                        Manage All <ArrowRight className="ml-1 h-3 w-3" />
                      </Button>
                    </Link>
                  </div>
                  <CardDescription className="text-xs">
                    Track every farmer lot from Inspector queue through LIVE bidding and locked orders.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  {overview.listings.slice(0, 6).map((lot) => (
                    <div
                      key={lot.id}
                      className="rounded-lg border border-[var(--border)] p-3 space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">
                          {lot.cropName} ({lot.quantityKg.toLocaleString('en-IN')} kg)
                        </span>
                        <Badge
                          variant={
                            lot.status === 'SOLD' || lot.status === 'LIVE_FOR_BIDS'
                              ? 'verified'
                              : lot.status === 'INSPECTOR_REJECTED'
                                ? 'rejected'
                                : 'pendingVerification'
                          }
                        >
                          {lot.status.replace(/_/g, ' ')}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-[var(--muted-foreground)]">
                        {lot.farmerName} ({lot.location}) • Reserve ₹{lot.reservePricePerKg}/kg •{' '}
                        {lot.bidCount} bid(s)
                        {lot.topBidPerKg ? ` • Top ₹${lot.topBidPerKg}/kg` : ''}
                      </p>
                    </div>
                  ))}
                  {overview.listings.length === 0 ? (
                    <p className="py-6 text-center text-[var(--muted-foreground)]">
                      No crop listings recorded yet.
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            </div>

            {/* Quick System Governance Summary */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                  Recent Registered Users &amp; Verification Readiness ({overview.users.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto text-xs">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)]">
                      <th className="py-2 pr-3 font-medium">Name</th>
                      <th className="py-2 pr-3 font-medium">Phone / Email</th>
                      <th className="py-2 pr-3 font-medium">Roles</th>
                      <th className="py-2 pr-3 font-medium">Onboarding / KYC</th>
                      <th className="py-2 font-medium">Account Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.users.slice(0, 8).map((u) => (
                      <tr key={u.id} className="border-b border-[var(--border)]/60">
                        <td className="py-2 pr-3 font-medium">{u.displayName}</td>
                        <td className="py-2 pr-3 text-[var(--muted-foreground)]">
                          {u.phoneNumber}
                          {u.email ? ` • ${u.email}` : ''}
                        </td>
                        <td className="py-2 pr-3">{u.roles.join(', ') || 'USER'}</td>
                        <td className="py-2 pr-3">
                          {u.farmerOnboardingStatus
                            ? `Farmer: ${u.farmerOnboardingStatus}`
                            : u.buyerEligibilityStatus
                              ? `Buyer: ${u.buyerEligibilityStatus}`
                              : 'System'}
                        </td>
                        <td className="py-2">
                          <Badge variant={u.status === 'ACTIVE' ? 'verified' : 'rejected'}>
                            {u.status}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
