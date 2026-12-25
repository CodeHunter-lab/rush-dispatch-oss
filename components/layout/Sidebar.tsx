"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Truck,
  Users,
  ClipboardList,
  KanbanSquare,
  GitCompare,
  Navigation,
  Calculator,
  BotMessageSquare,
  CheckSquare,
  FileBox,
  Building2,
  Receipt,
  BarChart3,
  GraduationCap,
  Settings,
  CreditCard,
  ChevronLeft,
  ChevronRight,
  Shield,
  Clock,
  Mail,
  Radio,
  Layers,
} from "lucide-react";

interface NavItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  category: "core" | "operations" | "financials" | "knowledge";
}

const NAV_ITEMS: NavItem[] = [
  { name: "Executive Dashboard", href: "/", icon: LayoutDashboard, category: "core" },
  { name: "Fleet Management", href: "/fleet", icon: Truck, category: "core" },
  { name: "Driver Records", href: "/drivers", icon: Users, category: "core" },
  { name: "Fleet Tracking & GPS", href: "/tracking", icon: Radio, badge: "GPS", category: "operations" },
  { name: "Load Intake Center", href: "/loads", icon: ClipboardList, badge: "Intake", category: "operations" },
  { name: "Dispatch Board", href: "/dispatch-board", icon: KanbanSquare, category: "operations" },
  { name: "Deterministic Match", href: "/matching", icon: GitCompare, category: "operations" },
  { name: "Route & Deadhead", href: "/routes", icon: Navigation, category: "operations" },
  { name: "Trip Economics", href: "/economics", icon: Calculator, category: "financials" },
  { name: "AI Copilot & Studio", href: "/copilot", icon: BotMessageSquare, badge: "AI", category: "operations" },
  { name: "Follow-Ups & Tasks", href: "/tasks", icon: CheckSquare, category: "operations" },
  { name: "Broker Comms & Inbox", href: "/communications", icon: Mail, badge: "Sync", category: "operations" },
  { name: "Documents & POD", href: "/documents", icon: FileBox, category: "operations" },
  { name: "Broker CRM", href: "/contacts", icon: Building2, category: "operations" },
  { name: "Invoices & Ledger", href: "/financials", icon: Receipt, category: "financials" },
  { name: "Reports & Analytics", href: "/analytics", icon: BarChart3, category: "financials" },
  { name: "Audit Trail", href: "/audit", icon: Shield, badge: "Log", category: "knowledge" },
  { name: "Trucking Learning", href: "/learning", icon: GraduationCap, badge: "Guide", category: "knowledge" },
  { name: "SaaS Billing & Plans", href: "/settings/billing", icon: CreditCard, badge: "Plans", category: "knowledge" },
  { name: "Integrations & APIs", href: "/settings/integrations", icon: Layers, badge: "Hub", category: "knowledge" },
  { name: "Settings & Config", href: "/settings", icon: Settings, category: "knowledge" },
];

interface SidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ mobileOpen = false, onCloseMobile }) => {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  React.useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseMobile?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        aria-label="Primary Navigation"
        className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r border-border bg-navy-950/95 transition-all duration-300 lg:static lg:z-30 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        } ${collapsed ? "lg:w-16 w-64" : "w-64"}`}
      >
      {/* Toggle button (desktop only) */}
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="hidden lg:flex absolute -right-3 top-20 z-40 w-6 h-6 rounded-full bg-navy-800 border border-border text-slate-300 hover:text-white items-center justify-center shadow-md transition-colors"
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      >
        {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
      </button>

      {/* Navigation List */}
      <div className="flex-1 py-4 px-3 space-y-6 overflow-y-auto">
        {/* Core Section */}
        <div>
          {!collapsed && (
            <div className="px-3 mb-2 text-[10px] font-bold tracking-wider uppercase text-zinc-500">
              Fleet & Dispatch
            </div>
          )}
          <div className="space-y-1">
            {NAV_ITEMS.filter((item) => item.category === "core").map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onCloseMobile}
                  className={`relative flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-all duration-150 ${
                    active
                      ? "bg-primary/15 text-highlight border border-primary/30 font-semibold before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-0.5 before:rounded-r before:bg-primary"
                      : "text-muted-foreground hover:text-foreground hover:bg-accent/60"
                  }`}
                  title={collapsed ? item.name : undefined}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? "text-primary" : "text-muted-foreground"}`} />
                  {!collapsed && <span className="truncate">{item.name}</span>}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Operations Section */}
        <div>
          {!collapsed && (
            <div className="px-3 mb-2 text-[10px] font-bold tracking-wider uppercase text-zinc-500">
              Operations & Matching
            </div>
          )}
          <div className="space-y-1">
            {NAV_ITEMS.filter((item) => item.category === "operations").map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onCloseMobile}
                  className={`relative flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-all duration-150 ${
                    active
                      ? "bg-primary/15 text-highlight border border-primary/30 font-semibold before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-0.5 before:rounded-r before:bg-primary"
                      : "text-muted-foreground hover:text-foreground hover:bg-accent/60"
                  }`}
                  title={collapsed ? item.name : undefined}
                >
                  <div className="flex items-center gap-3 truncate">
                    <Icon className={`w-4 h-4 shrink-0 ${active ? "text-primary" : "text-muted-foreground"}`} />
                    {!collapsed && <span className="truncate">{item.name}</span>}
                  </div>
                  {!collapsed && item.badge && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-secondary text-primary border border-border">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Financials Section */}
        <div>
          {!collapsed && (
            <div className="px-3 mb-2 text-[10px] font-bold tracking-wider uppercase text-zinc-500">
              Economics & Ledger
            </div>
          )}
          <div className="space-y-1">
            {NAV_ITEMS.filter((item) => item.category === "financials").map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onCloseMobile}
                  className={`relative flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-all duration-150 ${
                    active
                      ? "bg-primary/15 text-highlight border border-primary/30 font-semibold before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-0.5 before:rounded-r before:bg-primary"
                      : "text-muted-foreground hover:text-foreground hover:bg-accent/60"
                  }`}
                  title={collapsed ? item.name : undefined}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? "text-primary" : "text-muted-foreground"}`} />
                  {!collapsed && <span className="truncate">{item.name}</span>}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Knowledge & System */}
        <div>
          {!collapsed && (
            <div className="px-3 mb-2 text-[10px] font-bold tracking-wider uppercase text-zinc-500">
              Knowledge & System
            </div>
          )}
          <div className="space-y-1">
            {NAV_ITEMS.filter((item) => item.category === "knowledge").map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onCloseMobile}
                  className={`relative flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-all duration-150 ${
                    active
                      ? "bg-primary/15 text-highlight border border-primary/30 font-semibold before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-0.5 before:rounded-r before:bg-primary"
                      : "text-muted-foreground hover:text-foreground hover:bg-accent/60"
                  }`}
                  title={collapsed ? item.name : undefined}
                >
                  <div className="flex items-center gap-3 truncate">
                    <Icon className={`w-4 h-4 shrink-0 ${active ? "text-primary" : "text-muted-foreground"}`} />
                    {!collapsed && <span className="truncate">{item.name}</span>}
                  </div>
                  {!collapsed && item.badge && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-primary/15 text-primary border border-primary/30">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* Dispatcher Operating Mode Footer */}
      {!collapsed ? (
        <div className="p-3 border-t border-separator bg-navy-900/60">
          <div className="rounded-lg p-2.5 bg-background/60 border border-border text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-foreground">
              <Shield className="w-3.5 h-3.5 text-primary" />
              <span>Human Authorization</span>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground leading-snug">
              AI suggests &amp; drafts. Dispatcher authorizes every booking &amp; rate.
            </p>
          </div>
        </div>
      ) : (
        <div className="p-3 border-t border-separator flex justify-center text-primary">
          <Shield className="w-4 h-4" />
        </div>
      )}
    </aside>
    </>
  );
};
