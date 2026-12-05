'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  UserCheck,
  Users,
} from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api/client';
import { clearStoredTokens, getStoredTokens } from '@/lib/api/token-storage';
import {
  type AdminOverviewResponse,
  getAdminOverview,
  moderateWithdrawAdminListing,
  reactivateAdminUser,
  suspendAdminUser,
  updateAdminUserRoles,
} from '@/lib/admin-api';

export default function AdminControlsPage() {
  const router = useRouter();
  const [overview, setOverview] = React.useState<AdminOverviewResponse | null>(null);
  const [tab, setTab] = React.useState<'USERS' | 'LISTINGS' | 'ORDERS'>('USERS');
  const [userSearch, setUserSearch] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const loadOverview = React.useCallback(async () => {
    setError(null);
    try {
      if (!getStoredTokens()) {
        router.replace('/login');
        return;
      }
      const data = await getAdminOverview();
      setOverview(data);
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
        clearStoredTokens();
        router.replace('/login');
        return;
      }
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load Admin Control data.',
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  React.useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function handleSuspendToggle(userId: string, currentlyActive: boolean) {
    setBusyId(userId);
    setError(null);
    setNotice(null);
    try {
      if (currentlyActive) {
        await suspendAdminUser(userId, 'Suspended by Platform Administrator via Admin Controls.');
        setNotice('Account suspended and active sessions revoked.');
      } else {
        await reactivateAdminUser(userId, 'Reactivated by Platform Administrator.');
        setNotice('Account reactivated cleanly.');
      }
      await loadOverview();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to update account status.',
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleRole(
    userId: string,
    currentRoles: string[],
    roleCode: string,
  ) {
    setBusyId(`${userId}:${roleCode}`);
    setError(null);
    setNotice(null);
    const hasRole = currentRoles.includes(roleCode);
    const nextRoles = hasRole
      ? currentRoles.filter((r) => r !== roleCode)
      : [...currentRoles, roleCode];
    if (nextRoles.length === 0) {
      setError('A user must retain at least one role.');
      setBusyId(null);
      return;
    }
    try {
      await updateAdminUserRoles(
        userId,
        nextRoles,
        `Updated roles via Admin Controls (${nextRoles.join(', ')})`,
      );
      setNotice(`Updated user roles -> ${nextRoles.join(', ')}`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update roles.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleWithdrawListing(listingId: string) {
    setBusyId(listingId);
    setError(null);
    setNotice(null);
    try {
      await moderateWithdrawAdminListing(
        listingId,
        'Moderated and withdrawn by Platform Administrator.',
      );
      setNotice('Crop lot withdrawn from marketplace and audit-logged.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to withdraw listing.');
    } finally {
      setBusyId(null);
    }
  }

  const filteredUsers = (overview?.users ?? []).filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.phoneNumber.toLowerCase().includes(q) ||
      (u.email ?? '').toLowerCase().includes(q) ||
      u.roles.join(' ').toLowerCase().includes(q)
    );
  });

  return (
    <AppShell
      wide
      rightSlot={
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void loadOverview()}
          disabled={busyId !== null}
        >
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Refresh
        </Button>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <SlidersHorizontal className="h-6 w-6 text-[var(--primary)]" />
              Platform Admin Governance &amp; Controls
            </h1>
            <p className="text-sm text-[var(--muted-foreground)]">
              Suspend or reactivate accounts, grant or revoke Inspector/Admin/Buyer/Farmer roles, moderate crop lots, and audit settled orders.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={tab === 'USERS' ? 'default' : 'outline'}
              onClick={() => setTab('USERS')}
            >
              <Users className="mr-1.5 h-4 w-4" />
              Users &amp; Roles ({overview?.users.length ?? 0})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={tab === 'LISTINGS' ? 'default' : 'outline'}
              onClick={() => setTab('LISTINGS')}
            >
              <Building2 className="mr-1.5 h-4 w-4" />
              All Listings ({overview?.listings.length ?? 0})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={tab === 'ORDERS' ? 'default' : 'outline'}
              onClick={() => setTab('ORDERS')}
            >
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              Settled Orders ({overview?.orders.length ?? 0})
            </Button>
          </div>
        </div>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {notice ? (
          <Alert variant="success">
            <AlertTitle>Platform Governance Updated</AlertTitle>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        ) : null}

        {loading || !overview ? (
          <Skeleton className="h-72 rounded-xl" />
        ) : tab === 'USERS' ? (
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">
                    User Accounts &amp; Role Permissions
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Toggle role badges or suspend/reactivate user sessions instantly.
                  </CardDescription>
                </div>
                <Input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Filter name, phone, email, or role..."
                  className="max-w-xs text-xs"
                />
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {filteredUsers.map((u) => {
                const isActive = u.status === 'ACTIVE';
                return (
                  <div
                    key={u.id}
                    className="rounded-lg border border-[var(--border)] p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="flex items-center gap-2 font-semibold text-sm">
                          <UserCheck className="h-4 w-4 text-[var(--primary)]" />
                          {u.displayName}
                          <Badge variant={isActive ? 'verified' : 'rejected'}>
                            {u.status}
                          </Badge>
                        </p>
                        <p className="text-[11px] text-[var(--muted-foreground)]">
                          {u.phoneNumber}
                          {u.email ? ` • ${u.email}` : ''}
                          {u.farmerOnboardingStatus
                            ? ` • Farmer Onboarding: ${u.farmerOnboardingStatus}`
                            : ''}
                          {u.buyerEligibilityStatus
                            ? ` • Buyer Eligibility: ${u.buyerEligibilityStatus}`
                            : ''}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant={isActive ? 'destructive' : 'default'}
                        disabled={busyId !== null}
                        onClick={() => void handleSuspendToggle(u.id, isActive)}
                      >
                        {isActive ? (
                          <>
                            <ShieldAlert className="mr-1.5 h-3.5 w-3.5" />
                            Suspend Account
                          </>
                        ) : (
                          'Reactivate Account'
                        )}
                      </Button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] text-[var(--muted-foreground)]">
                        Roles:
                      </span>
                      {(
                        [
                          'FARMER',
                          'BUYER',
                          'VERIFICATION_OFFICER',
                          'PLATFORM_ADMINISTRATOR',
                        ] as const
                      ).map((roleCode) => {
                        const assigned = u.roles.includes(roleCode);
                        return (
                          <button
                            key={roleCode}
                            type="button"
                            disabled={busyId !== null}
                            onClick={() => void handleToggleRole(u.id, u.roles, roleCode)}
                            className={`rounded px-2 py-0.5 text-[11px] font-medium border transition ${
                              assigned
                                ? 'border-[var(--primary)] bg-[var(--accent)] text-[var(--accent-foreground)]'
                                : 'border-[var(--border)] bg-white text-[var(--muted-foreground)] hover:bg-[var(--muted)]'
                            }`}
                          >
                            {assigned ? '✓ ' : '+ '}
                            {roleCode}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ) : tab === 'LISTINGS' ? (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                All Crop Listings Across Platform ({overview.listings.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {overview.listings.map((lot) => (
                <div
                  key={lot.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] p-3"
                >
                  <div className="space-y-0.5">
                    <p className="font-semibold text-sm">
                      {lot.cropName} — {lot.quantityKg.toLocaleString('en-IN')} kg
                    </p>
                    <p className="text-[11px] text-[var(--muted-foreground)]">
                      Farmer: {lot.farmerName} ({lot.farmerPhone}) • {lot.location} •
                      Reserve ₹{lot.reservePricePerKg}/kg • Bids: {lot.bidCount}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        lot.status === 'LIVE_FOR_BIDS' || lot.status === 'SOLD'
                          ? 'verified'
                          : lot.status === 'INSPECTOR_REJECTED' ||
                              lot.status === 'WITHDRAWN_SELL_ELSEWHERE'
                            ? 'rejected'
                            : 'pendingVerification'
                      }
                    >
                      {lot.status.replace(/_/g, ' ')}
                    </Badge>
                    {lot.status === 'LIVE_FOR_BIDS' ||
                    lot.status === 'PENDING_INSPECTOR_REVIEW' ||
                    lot.status === 'AWAITING_FARMER_CONFIRMATION' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyId !== null}
                        onClick={() => void handleWithdrawListing(lot.id)}
                      >
                        <AlertTriangle className="mr-1.5 h-3.5 w-3.5 text-amber-700" />
                        Withdraw Lot
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Locked Settlement Orders ({overview.orders.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              {overview.orders.length === 0 ? (
                <p className="py-8 text-center text-[var(--muted-foreground)]">
                  No locked orders yet.
                </p>
              ) : (
                overview.orders.map((ord) => (
                  <div
                    key={ord.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3"
                  >
                    <div>
                      <p className="font-semibold text-sm">
                        {ord.cropName} ({ord.quantityKg.toLocaleString('en-IN')} kg)
                      </p>
                      <p className="text-[11px] text-[var(--muted-foreground)]">
                        Farmer: {ord.farmerPhone} • Winning Buyer: {ord.aliasCode} • ₹
                        {ord.pricePerKg}/kg ({ord.deliveryMode})
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-emerald-900">
                        Gross ₹{ord.grossAmount.toLocaleString('en-IN')}
                      </p>
                      <p className="text-[11px] text-emerald-800">
                        Farmer Net: ₹{ord.netFarmerPayout.toLocaleString('en-IN')}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
