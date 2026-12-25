'use client';

import React, { useState, useEffect } from 'react';
import {
  CreditCard,
  CheckCircle,
  AlertTriangle,
  ArrowUpRight,
  Shield,
  Layers,
  Zap,
  Clock,
  HardDrive,
  Mail,
  Radio,
  FileText,
  RotateCw,
  ExternalLink,
} from 'lucide-react';
import { useToast } from '@/components/ui/Toast';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

interface PlanConfig {
  id: string;
  name: string;
  description: string;
  tierLevel: number;
  monthlyPriceCents: number;
  annualPriceCents: number;
  currency: string;
  featuresList: string[];
  isCurrent: boolean;
}

interface UsageMetric {
  current: number;
  limit: number;
}

interface BillingData {
  currentPlan: {
    id: string;
    name: string;
    description: string;
    status: string;
    provider: string;
    currentPeriodStart: string;
    currentPeriodEnd: string;
    cancelAtPeriodEnd: boolean;
    trialEnd?: string | null;
  };
  usage: {
    seats: UsageMetric;
    trucks: UsageMetric;
    drivers: UsageMetric;
    activeLoads: UsageMetric;
    aiRequests: UsageMetric;
    storageMb: UsageMetric;
    emailAccounts: UsageMetric;
    telematicsConnections: UsageMetric;
  };
  availablePlans: PlanConfig[];
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    amountDueCents: number;
    amountPaidCents: number;
    currency: string;
    status: string;
    periodStart: string;
    periodEnd: string;
    paidAt: string | null;
  }>;
  providerName: string;
  isSimulated: boolean;
}

export default function BillingSettingsPage() {
  const { toast } = useToast();
  const [data, setData] = useState<BillingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [billingInterval, setBillingInterval] = useState<'monthly' | 'annual'>('monthly');
  const [upgradingPlanId, setUpgradingPlanId] = useState<string | null>(null);
  const [isCancelConfirmOpen, setIsCancelConfirmOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const fetchBillingData = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/billing');
      if (!res.ok) throw new Error('Failed to load billing data');
      const json = await res.json();
      setData(json);
    } catch (err: any) {
      toast.error('Failed to load subscription settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBillingData();
  }, []);

  const handleCheckout = async (planId: string) => {
    try {
      setUpgradingPlanId(planId);
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId, billingInterval }),
      });

      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Checkout failed');

      if (result.isSimulated) {
        toast.success(`Upgraded to ${planId} (Simulated). Your fleet limits have expanded!`);
        await fetchBillingData();
      } else if (result.url) {
        window.location.href = result.url;
      }
    } catch (err: any) {
      toast.error(err.message || 'Upgrade request failed');
    } finally {
      setUpgradingPlanId(null);
    }
  };

  const handleCancelSubscription = async () => {
    try {
      setActionLoading(true);
      const res = await fetch('/api/billing/subscription/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ atPeriodEnd: true }),
      });
      if (!res.ok) throw new Error('Failed to schedule cancellation');
      toast.warning('Subscription scheduled to cancel at period end.');
      await fetchBillingData();
    } catch (err: any) {
      toast.error(err.message || 'Cancellation failed');
    } finally {
      setActionLoading(false);
      setIsCancelConfirmOpen(false);
    }
  };

  const handleResumeSubscription = async () => {
    try {
      setActionLoading(true);
      const res = await fetch('/api/billing/subscription/resume', { method: 'POST' });
      if (!res.ok) throw new Error('Failed to resume subscription');
      toast.success('Subscription renewed and resumed!');
      await fetchBillingData();
    } catch (err: any) {
      toast.error(err.message || 'Resume failed');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="p-8 space-y-6 max-w-7xl mx-auto animate-pulse">
        <div className="h-10 bg-slate-800 rounded w-64" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="h-44 bg-navy-900 border border-border rounded-xl" />
          <div className="h-44 bg-navy-900 border border-border rounded-xl" />
          <div className="h-44 bg-navy-900 border border-border rounded-xl" />
        </div>
      </div>
    );
  }

  const { currentPlan, usage, availablePlans, invoices, isSimulated } = data;

  return (
    <div className="p-8 space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-border pb-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight text-white flex items-center gap-3">
              <CreditCard className="w-8 h-8 text-blue-500" />
              SaaS Billing & Subscriptions
            </h1>
            {isSimulated && (
              <span className="bg-amber-500/10 text-amber-400 border border-amber-500/30 text-xs px-2.5 py-1 rounded-full font-medium">
                Mock Simulation Mode
              </span>
            )}
          </div>
          <p className="text-slate-400 text-sm mt-1">
            Manage your Rush Dispatch subscription plan, live usage entitlements, and billing history.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={fetchBillingData}
            className="flex items-center gap-2 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium rounded-lg transition-colors border border-border"
          >
            <RotateCw className="w-4 h-4" />
            Refresh
          </button>
        </div>
      </div>

      {/* Advisory Banner */}
      <div className="bg-navy-900/90 border border-border rounded-xl p-4 flex items-start gap-4">
        <Shield className="w-5 h-5 text-primary mt-0.5 shrink-0" />
        <div className="text-xs text-slate-300 space-y-1">
          <div className="font-semibold text-white">Non-Destructive Development Notice & Pricing Disclaimer</div>
          <p>
            Plans and limits displayed below represent provisional product tiers for testing and local development.
            Pricing is not finalized. Existing development carrier records are protected under grandfathered development policies.
          </p>
        </div>
      </div>

      {/* Current Plan Card */}
      <div className="bg-navy-900 border border-border rounded-xl p-6">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <div className="flex items-center gap-3">
              <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold">Active Plan</span>
              <span
                className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
                  currentPlan.status === 'ACTIVE'
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                }`}
              >
                {currentPlan.status}
              </span>
              {currentPlan.cancelAtPeriodEnd && (
                <span className="bg-rose-500/20 text-rose-400 border border-rose-500/30 text-xs px-2 py-0.5 rounded-full font-medium">
                  Cancels at period end
                </span>
              )}
            </div>
            <h2 className="text-2xl font-bold text-white mt-1">{currentPlan.name}</h2>
            <p className="text-slate-400 text-sm mt-0.5">{currentPlan.description}</p>
          </div>

          <div className="flex items-center gap-3">
            {currentPlan.cancelAtPeriodEnd ? (
              <button
                onClick={handleResumeSubscription}
                disabled={actionLoading}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                Resume Plan
              </button>
            ) : (
              currentPlan.id !== 'FREE' && (
                <button
                  onClick={() => setIsCancelConfirmOpen(true)}
                  className="px-4 py-2 bg-slate-800 hover:bg-rose-900/30 text-slate-300 hover:text-rose-400 text-sm font-medium rounded-lg transition-colors border border-border hover:border-rose-800/40"
                >
                  Cancel Subscription
                </button>
              )
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 pt-6 border-t border-border/60 text-sm">
          <div>
            <span className="text-slate-500 block text-xs">Current Period Start</span>
            <span className="text-slate-200 font-mono">
              {new Date(currentPlan.currentPeriodStart).toLocaleDateString()}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block text-xs">Renewal / Expiration</span>
            <span className="text-slate-200 font-mono">
              {new Date(currentPlan.currentPeriodEnd).toLocaleDateString()}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block text-xs">Payment Provider</span>
            <span className="text-slate-200 font-semibold">{currentPlan.provider}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-xs">Billing Interval</span>
            <span className="text-slate-200">Monthly</span>
          </div>
        </div>
      </div>

      {/* Usage Metering Overview */}
      <div className="space-y-4">
        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <Zap className="w-5 h-5 text-amber-400" />
          Feature Entitlements & Metered Usage
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <UsageCard
            label="Power Units / Trucks"
            current={usage.trucks.current}
            limit={usage.trucks.limit}
            unit="units"
            icon={<Layers className="w-4 h-4 text-primary" />}
          />
          <UsageCard
            label="Active Drivers"
            current={usage.drivers.current}
            limit={usage.drivers.limit}
            unit="drivers"
            icon={<Shield className="w-4 h-4 text-emerald-400" />}
          />
          <UsageCard
            label="Active Loads"
            current={usage.activeLoads.current}
            limit={usage.activeLoads.limit}
            unit="loads"
            icon={<Clock className="w-4 h-4 text-indigo-400" />}
          />
          <UsageCard
            label="Monthly AI Requests"
            current={usage.aiRequests.current}
            limit={usage.aiRequests.limit}
            unit="queries"
            icon={<Zap className="w-4 h-4 text-amber-400" />}
          />
          <UsageCard
            label="Document Storage"
            current={usage.storageMb.current}
            limit={usage.storageMb.limit}
            unit="MB"
            icon={<HardDrive className="w-4 h-4 text-purple-400" />}
          />
          <UsageCard
            label="Broker Mailboxes"
            current={usage.emailAccounts.current}
            limit={usage.emailAccounts.limit}
            unit="inboxes"
            icon={<Mail className="w-4 h-4 text-sky-400" />}
          />
          <UsageCard
            label="Telematics / ELD"
            current={usage.telematicsConnections.current}
            limit={usage.telematicsConnections.limit}
            unit="connections"
            icon={<Radio className="w-4 h-4 text-teal-400" />}
          />
          <UsageCard
            label="Dispatcher Seats"
            current={usage.seats.current}
            limit={usage.seats.limit}
            unit="seats"
            icon={<CreditCard className="w-4 h-4 text-pink-400" />}
          />
        </div>
      </div>

      {/* Plan Comparison Grid */}
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h3 className="text-xl font-bold text-white">Available Plans & Upgrades</h3>
            <p className="text-slate-400 text-xs mt-0.5">
              Select a tier to expand fleet capacity and unlock premium automation.
            </p>
          </div>

          <div className="inline-flex items-center p-1 bg-navy-900 border border-border rounded-lg">
            <button
              onClick={() => setBillingInterval('monthly')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                billingInterval === 'monthly'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Monthly Billing
            </button>
            <button
              onClick={() => setBillingInterval('annual')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                billingInterval === 'annual'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Annual Billing (Save ~16%)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          {availablePlans.map((plan) => {
            const isCurrent = plan.id === currentPlan.id;
            const price =
              plan.monthlyPriceCents === 0
                ? '$0'
                : billingInterval === 'annual'
                ? `$${(plan.annualPriceCents / 1200).toFixed(0)}/mo`
                : `$${(plan.monthlyPriceCents / 100).toFixed(0)}/mo`;

            return (
              <div
                key={plan.id}
                className={`flex flex-col justify-between bg-navy-900 border rounded-2xl p-6 transition-all ${
                  isCurrent
                    ? 'border-blue-500/80 ring-2 ring-blue-500/20'
                    : 'border-border hover:border-border'
                }`}
              >
                <div>
                  <div className="flex justify-between items-center mb-2">
                    <h4 className="text-lg font-bold text-white">{plan.name}</h4>
                    {isCurrent && (
                      <span className="bg-blue-500/20 text-primary text-[10px] font-bold px-2 py-0.5 rounded-full border border-primary/30">
                        CURRENT
                      </span>
                    )}
                  </div>
                  <p className="text-slate-400 text-xs mb-4 min-h-[32px]">{plan.description}</p>
                  <div className="mb-6">
                    <span className="text-3xl font-extrabold text-white tracking-tight">{price}</span>
                    {plan.monthlyPriceCents > 0 && (
                      <span className="text-slate-500 text-xs ml-1 font-medium">
                        {billingInterval === 'annual' ? 'billed annually' : 'per month'}
                      </span>
                    )}
                  </div>

                  <ul className="space-y-2.5 text-xs text-slate-300 mb-6">
                    {plan.featuresList.map((f, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <CheckCircle className="w-3.5 h-3.5 text-primary mt-0.5 shrink-0" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  onClick={() => handleCheckout(plan.id)}
                  disabled={isCurrent || upgradingPlanId !== null}
                  className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 ${
                    isCurrent
                      ? 'bg-slate-800 text-slate-400 cursor-default'
                      : 'bg-primary hover:bg-primary-hover text-primary-foreground shadow-lg shadow-blue-600/20'
                  }`}
                >
                  {upgradingPlanId === plan.id ? (
                    'Processing...'
                  ) : isCurrent ? (
                    'Current Plan'
                  ) : (
                    <>
                      <span>Upgrade to {plan.name}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* SaaS Invoices & History */}
      <div className="space-y-4">
        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <FileText className="w-5 h-5 text-slate-400" />
          Subscription Billing History
        </h3>

        <div className="bg-navy-900 border border-border rounded-xl overflow-hidden">
          {invoices.length === 0 ? (
            <div className="p-8 text-center text-slate-500 text-sm">
              No subscription invoices generated yet.
            </div>
          ) : (
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="bg-navy-950/60 text-slate-400 text-xs uppercase border-b border-border">
                <tr>
                  <th className="py-3 px-4">Invoice #</th>
                  <th className="py-3 px-4">Billing Period</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Paid Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-800/30">
                    <td className="py-3 px-4 font-mono text-xs text-white">
                      {inv.invoiceNumber || inv.id.slice(0, 10)}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {new Date(inv.periodStart).toLocaleDateString()} —{' '}
                      {new Date(inv.periodEnd).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 font-bold text-white">
                      ${(inv.amountPaidCents / 100).toFixed(2)} {inv.currency}
                    </td>
                    <td className="py-3 px-4">
                      <span className="bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[10px] px-2 py-0.5 rounded-full font-bold">
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-400">
                      {inv.paidAt ? new Date(inv.paidAt).toLocaleDateString() : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Cancellation Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isCancelConfirmOpen}
        title="Schedule Subscription Cancellation?"
        description="Your subscription will remain active until the end of your current billing period. Existing fleet records and loads will not be deleted."
        confirmLabel="Confirm Cancellation"
        cancelLabel="Keep Subscription"
        onConfirm={handleCancelSubscription}
        onClose={() => setIsCancelConfirmOpen(false)}
      />
    </div>
  );
}

function UsageCard({
  label,
  current,
  limit,
  unit,
  icon,
}: {
  label: string;
  current: number;
  limit: number;
  unit: string;
  icon: React.ReactNode;
}) {
  const percentage = limit > 0 ? Math.min(100, Math.round((current / limit) * 100)) : 0;
  const isHigh = percentage >= 85;

  return (
    <div className="bg-navy-900 border border-border rounded-xl p-4 space-y-3">
      <div className="flex justify-between items-center text-xs text-slate-400 font-medium">
        <span className="flex items-center gap-1.5">{icon} {label}</span>
        <span className={isHigh ? 'text-amber-400 font-bold' : 'text-slate-300'}>
          {percentage}%
        </span>
      </div>

      <div className="flex items-baseline gap-1.5">
        <span className="text-2xl font-bold text-white">{current}</span>
        <span className="text-slate-500 text-xs">/ {limit} {unit}</span>
      </div>

      <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            isHigh ? 'bg-amber-400' : 'bg-blue-500'
          }`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}
