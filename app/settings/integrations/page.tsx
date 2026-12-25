"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Layers,
  BotMessageSquare,
  Mail,
  CreditCard,
  Radio,
  HardDrive,
  ShieldCheck,
  ExternalLink,
  RotateCw,
  Sliders,
  CheckCircle2,
  AlertTriangle,
  Info,
  Server,
  Zap,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { IntegrationSummary } from "@/app/api/integrations/status/route";

export default function IntegrationsPage() {
  const { toast } = useToast();
  const [integrations, setIntegrations] = useState<IntegrationSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedGuide, setSelectedGuide] = useState<string | null>(null);

  const fetchStatus = async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/integrations/status");
      if (res.ok) {
        const data = await res.json();
        setIntegrations(data.integrations || []);
      } else {
        toast.error("Failed to fetch integration statuses");
      }
    } catch {
      toast.error("Network error while connecting to integrations service");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const getStatusBadge = (status: IntegrationSummary["status"], isSimulated: boolean) => {
    switch (status) {
      case "CONNECTED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Connected (Live)
          </span>
        );
      case "CONFIGURED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-primary/15 text-primary border border-primary/30">
            <CheckCircle2 className="w-3 h-3" />
            Configured
          </span>
        );
      case "MOCK_MODE":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
            <Zap className="w-3 h-3" />
            Mock Sandbox
          </span>
        );
      case "REQUIRES_VERIFICATION":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-purple-500/15 text-purple-300 border border-purple-500/30">
            <AlertTriangle className="w-3 h-3" />
            Requires Verification
          </span>
        );
      case "NOT_CONFIGURED":
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-zinc-800 text-zinc-400 border border-zinc-700">
            Not Configured
          </span>
        );
    }
  };

  const getIcon = (category: IntegrationSummary["category"]) => {
    switch (category) {
      case "AI":
        return <BotMessageSquare className="w-5 h-5 text-indigo-400" />;
      case "COMMUNICATION":
        return <Mail className="w-5 h-5 text-primary" />;
      case "BILLING":
        return <CreditCard className="w-5 h-5 text-emerald-400" />;
      case "TELEMATICS":
        return <Radio className="w-5 h-5 text-teal-400" />;
      case "STORAGE":
        return <HardDrive className="w-5 h-5 text-purple-400" />;
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
              <Layers className="w-6 h-6 text-primary" />
              External Service Integrations & API Hub
            </h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
              Module 22
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Centralized hub for managing AI, email communication, subscription billing, fleet telematics, and cloud document storage.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchStatus}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 disabled:opacity-50 text-xs font-semibold text-zinc-300 border border-border transition-colors"
          >
            <RotateCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin text-primary" : ""}`} />
            <span>Refresh Status</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-border/60 pb-3">
        <Link
          href="/settings"
          className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-white transition-colors flex items-center gap-1.5"
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Operational Settings</span>
        </Link>
        <Link
          href="/settings/billing"
          className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-white transition-colors flex items-center gap-1.5"
        >
          <CreditCard className="w-3.5 h-3.5" />
          <span>SaaS Billing & Subscriptions</span>
        </Link>
        <Link
          href="/settings/integrations"
          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-primary/15 text-primary border border-primary/30 flex items-center gap-1.5"
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Integrations & API Hub</span>
        </Link>
      </div>

      {/* Security & Provenance Banner */}
      <div className="bg-navy-950/90 border border-blue-500/20 rounded-xl p-4 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-emerald-400 mt-0.5 shrink-0" />
        <div className="text-xs text-zinc-300 space-y-1">
          <div className="font-semibold text-white">Integration Safety & Multi-Tenant Shield Active</div>
          <p className="text-zinc-400 text-[11px] leading-relaxed">
            All external service tokens and refresh credentials are encrypted with AES-256-GCM before database storage. 
            No live external API calls (paid AI, real emails, telematics polling, or payment charges) are executed without explicit authorization. 
            Offline sandbox mocks ensure complete operational testability with zero unexpected expenses.
          </p>
        </div>
      </div>

      {/* Integrations Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {integrations.map((item) => (
          <div
            key={item.id}
            className="rounded-xl border border-border bg-navy-900/60 p-5 flex flex-col justify-between hover:border-border transition-all space-y-4 shadow-sm"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="p-2.5 rounded-lg bg-navy-950 border border-border/60">
                  {getIcon(item.category)}
                </div>
                {getStatusBadge(item.status, item.isSimulated)}
              </div>

              <div>
                <h3 className="font-bold text-white text-sm">{item.name}</h3>
                <span className="text-[10px] uppercase tracking-wider font-semibold text-zinc-400">
                  Provider: {item.provider}
                </span>
              </div>

              <p className="text-xs text-zinc-300 leading-relaxed min-h-[40px]">
                {item.details}
              </p>
            </div>

            <div className="pt-3 border-t border-border/40 flex items-center justify-between text-xs">
              <button
                onClick={() => setSelectedGuide(selectedGuide === item.id ? null : item.id)}
                className="text-[11px] text-primary hover:text-highlight font-medium inline-flex items-center gap-1"
              >
                <Info className="w-3 h-3" />
                <span>Setup Guide</span>
              </button>

              {item.category === "AI" && (
                <Link
                  href="/copilot"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-300 hover:text-white"
                >
                  <span>Open Studio</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              )}
              {item.category === "COMMUNICATION" && (
                <Link
                  href="/communications"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-300 hover:text-white"
                >
                  <span>Open Inbox</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              )}
              {item.category === "BILLING" && (
                <Link
                  href="/settings/billing"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-300 hover:text-white"
                >
                  <span>Manage Plans</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              )}
              {item.category === "TELEMATICS" && (
                <Link
                  href="/tracking"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-300 hover:text-white"
                >
                  <span>Fleet Map</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              )}
              {item.category === "STORAGE" && (
                <Link
                  href="/documents"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-300 hover:text-white"
                >
                  <span>Documents</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              )}
            </div>

            {/* In-Card Collapsible Setup Guide */}
            {selectedGuide === item.id && (
              <div className="p-3 rounded-lg bg-navy-950 border border-primary/30 text-[11px] text-zinc-300 space-y-1.5 animate-in fade-in duration-200">
                <div className="font-bold text-white flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5 text-primary" />
                  <span>Staging & Production Configuration:</span>
                </div>
                {item.id === "gemini-ai" && (
                  <p>
                    Set <code className="text-highlight font-mono">GEMINI_API_KEY</code> and optional{" "}
                    <code className="text-highlight font-mono">GEMINI_MODEL=gemini-flash-lite-latest</code> in your server environment vault.
                  </p>
                )}
                {item.id === "google-gmail" && (
                  <p>
                    Configure Google Cloud Console OAuth 2.0 Web Client credentials:{" "}
                    <code className="text-highlight font-mono">GMAIL_CLIENT_ID</code> and{" "}
                    <code className="text-highlight font-mono">GMAIL_CLIENT_SECRET</code>. Set redirect URI to{" "}
                    <code className="text-highlight font-mono">/api/email/callback</code>.
                  </p>
                )}
                {item.id === "microsoft-outlook" && (
                  <p>
                    Register an Azure App with Microsoft Graph permissions (<code className="text-highlight font-mono">Mail.Read, Mail.Send</code>). Set{" "}
                    <code className="text-highlight font-mono">MICROSOFT_CLIENT_ID</code> and{" "}
                    <code className="text-highlight font-mono">MICROSOFT_CLIENT_SECRET</code>.
                  </p>
                )}
                {item.id === "stripe-billing" && (
                  <p>
                    Set <code className="text-highlight font-mono">STRIPE_SECRET_KEY=sk_test_...</code> and{" "}
                    <code className="text-highlight font-mono">STRIPE_WEBHOOK_SECRET=whsec_...</code> in your vault. Point webhook endpoint to{" "}
                    <code className="text-highlight font-mono">/api/billing/webhook</code>.
                  </p>
                )}
                {item.id === "fleet-telematics" && (
                  <p>
                    Connect Samsara, Motive, or Geotab API tokens in Fleet Tracking. Observations are strictly validated with straight-line Haversine math.
                  </p>
                )}
                {item.id === "document-storage" && (
                  <p>
                    Set <code className="text-highlight font-mono">STORAGE_PROVIDER=s3</code>,{" "}
                    <code className="text-highlight font-mono">S3_BUCKET_NAME</code>, and AWS or Cloudflare R2 credentials. Files are tenant-scoped under{" "}
                    <code className="text-highlight font-mono">orgs/[orgId]/</code>.
                  </p>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
