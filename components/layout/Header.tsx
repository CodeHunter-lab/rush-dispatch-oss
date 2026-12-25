"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/Toast";
import {
  Truck,
  Plus,
  Bell,
  Search,
  SlidersHorizontal,
  ShieldCheck,
  FileText,
  DollarSign,
  ChevronDown,
  Menu,
  Sun,
  Moon,
  Palette,
} from "lucide-react";
import { useTheme, ThemeMode } from "@/components/theme/ThemeProvider";

interface UserSessionInfo {
  name: string;
  email: string;
  role: string;
  organizationName: string;
}

interface HeaderProps {
  onOpenQuickAction?: (action: "truck" | "load" | "calculator") => void;
  onToggleMobileMenu?: () => void;
}

const THEME_CYCLE: ThemeMode[] = ["emerald", "navy", "charcoal", "light"];
const THEME_LABELS: Record<ThemeMode, string> = {
  emerald: "Emerald Command",
  navy: "Command Navy",
  charcoal: "Modern Charcoal",
  light: "Daylight Ops",
};

export const Header: React.FC<HeaderProps> = ({ onOpenQuickAction, onToggleMobileMenu }) => {
  const router = useRouter();
  const { toast } = useToast();
  const { theme, setTheme } = useTheme();
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [userSession, setUserSession] = useState<UserSessionInfo | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Array<{ type: string; id: string; title: string; subtitle: string; href: string }>>([]);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [notifications, setNotifications] = useState<Array<{ id: string; title: string; message: string; severity: string; href: string; createdAt: string }>>([]);
  const searchInputRef = React.useRef<HTMLInputElement>(null);
  const unreadCount = notifications.length;

  const loadNotifications = React.useCallback(() => {
    fetch("/api/notifications")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.notifications) setNotifications(data.notifications);
      })
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    loadNotifications();
    const onDataChanged = () => loadNotifications();
    window.addEventListener("rush-data-changed", onDataChanged);
    return () => window.removeEventListener("rush-data-changed", onDataChanged);
  }, [loadNotifications]);

  React.useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(q)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.results) {
            setSearchResults(data.results);
            setShowSearchDropdown(true);
          }
        })
        .catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const cycleTheme = () => {
    const nextIdx = (THEME_CYCLE.indexOf(theme) + 1) % THEME_CYCLE.length;
    const nextTheme = THEME_CYCLE[nextIdx];
    setTheme(nextTheme);
    toast.info(`Theme: ${THEME_LABELS[nextTheme]}`);
  };

  React.useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user) {
          setUserSession({
            name: data.user.name,
            email: data.user.email,
            role: data.user.role,
            organizationName: data.organization?.name || "Rush Logistics LLC",
          });
        }
      })
      .catch(() => {});
  }, []);

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border bg-navy-900/90 backdrop-blur-md">
      <div className="flex h-16 items-center justify-between px-4 sm:px-6">
        {/* Brand & Workspace Mode */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleMobileMenu}
            className="lg:hidden p-2 rounded-lg border border-border bg-navy-950/70 text-slate-300 hover:text-white transition-colors"
            aria-label="Toggle navigation menu"
          >
            <Menu className="w-4 h-4" />
          </button>
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="w-9 h-9 rounded-lg bg-primary flex items-center justify-center text-primary-foreground shadow-sm group-hover:bg-primary-hover transition-colors">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-base sm:text-lg text-foreground tracking-tight whitespace-nowrap">Rush Dispatch</span>
                <span className="hidden sm:inline-flex text-[10px] font-semibold tracking-wider uppercase px-1.5 py-0.5 rounded bg-primary/15 text-primary border border-primary/30">
                  Emerald Command
                </span>
              </div>
              <div className="hidden sm:flex text-[11px] text-muted-foreground items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-success" />
                <span>US Trucking Dispatch Console</span>
              </div>
            </div>
          </Link>
        </div>

        {/* Global Quick Search Bar */}
        <div className="hidden md:flex items-center flex-1 max-w-md mx-6 relative">
          <form
            className="relative w-full"
            onSubmit={(e) => {
              e.preventDefault();
              const q = searchQuery.trim();
              setShowSearchDropdown(false);
              if (q) router.push(`/loads?search=${encodeURIComponent(q)}`);
            }}
          >
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => searchResults.length > 0 && setShowSearchDropdown(true)}
              onBlur={() => setTimeout(() => setShowSearchDropdown(false), 180)}
              placeholder="Search loads, unit #, broker name, MC/DOT, ref #..."
              aria-label="Global dispatch search"
              className="w-full h-9 pl-9 pr-14 rounded-lg bg-navy-950/80 border border-border text-sm text-white placeholder:text-muted-foreground/70 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
            />
            <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 bg-navy-800 rounded border border-border">
              Ctrl+K
            </kbd>
          </form>

          {showSearchDropdown && searchResults.length > 0 && (
            <div className="absolute left-0 right-0 top-11 rounded-xl bg-card border border-border shadow-2xl p-2 z-50 max-h-80 overflow-y-auto">
              {searchResults.map((item) => (
                <Link
                  key={`${item.type}-${item.id}`}
                  href={item.href}
                  onClick={() => setShowSearchDropdown(false)}
                  className="flex items-start justify-between gap-2 p-2 rounded-lg hover:bg-secondary/60 transition-colors text-xs"
                >
                  <div>
                    <div className="font-semibold text-foreground">{item.title}</div>
                    <div className="text-[11px] text-muted-foreground">{item.subtitle}</div>
                  </div>
                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-primary/15 text-primary shrink-0">
                    {item.type}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Right Action Icons & Controls */}
        <div className="flex items-center gap-2.5">
          {/* Quick Theme Switcher */}
          <button
            type="button"
            onClick={cycleTheme}
            title={`Switch Theme (Current: ${THEME_LABELS[theme]})`}
            aria-label={`Switch theme, current ${THEME_LABELS[theme]}`}
            className="p-2 rounded-lg border border-border bg-navy-950/60 hover:bg-navy-800 text-slate-300 hover:text-white transition-colors"
          >
            {theme === "light" ? (
              <Sun className="w-4 h-4 text-amber-500" />
            ) : theme === "charcoal" ? (
              <Moon className="w-4 h-4 text-zinc-300" />
            ) : (
              <Palette className="w-4 h-4 text-primary" />
            )}
          </button>
          {/* Quick Action Buttons */}
          <div className="hidden sm:flex items-center gap-2">
            <Link
              href="/loads"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold shadow-sm transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Intake Load</span>
            </Link>
            <Link
              href="/fleet"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-secondary hover:bg-accent border border-border text-foreground text-xs font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Truck</span>
            </Link>
          </div>

          {/* Notifications Dropdown */}
          <div className="relative">
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              className="relative p-2 rounded-lg bg-secondary/80 hover:bg-accent text-muted-foreground hover:text-foreground border border-border transition-colors"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 rounded-xl bg-navy-900 border border-border shadow-2xl p-3 z-50 animate-in fade-in slide-in-from-top-2">
                <div className="flex items-center justify-between pb-2 border-b border-border/80">
                  <span className="text-xs font-semibold text-white">Operational Notifications</span>
                  <span className="text-[11px] text-muted-foreground">{notifications.length} total</span>
                </div>
                <div className="mt-2 space-y-2 max-h-64 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <div className="p-3 text-center text-xs text-muted-foreground">
                      No active alerts or overdue items.
                    </div>
                  ) : (
                    notifications.map((notif) => (
                      <Link
                        key={notif.id}
                        href={notif.href}
                        onClick={() => setShowNotifications(false)}
                        className="block p-2.5 rounded-lg bg-navy-950/60 border border-navy-800 text-xs hover:border-primary/40 transition-colors"
                      >
                        <div className="font-semibold text-white">{notif.title}</div>
                        <div className="text-muted-foreground mt-0.5">{notif.message}</div>
                        <div className="text-[10px] text-zinc-500 mt-1">
                          {new Date(notif.createdAt).toLocaleDateString()}
                        </div>
                      </Link>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Remote Dispatcher Profile Badge */}
          <div className="relative">
            <button
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              className="flex items-center gap-2 pl-2 border-l border-border/80 hover:opacity-90 transition-opacity"
            >
              <div className="w-8 h-8 rounded-full bg-primary/15 border border-primary/35 flex items-center justify-center text-primary font-bold text-xs">
                {userSession ? userSession.name.charAt(0) : "RD"}
              </div>
              <div className="hidden lg:block text-left text-xs">
                <div className="font-semibold text-white truncate max-w-[120px]">
                  {userSession?.name || "Remote Dispatcher"}
                </div>
                <div className="text-[10px] text-muted-foreground truncate max-w-[120px]">
                  {userSession?.organizationName || "Rush Logistics"}
                </div>
              </div>
            </button>

            {showProfileMenu && (
              <div className="absolute right-0 mt-2 w-64 rounded-xl bg-navy-900 border border-border shadow-2xl p-3 z-50 animate-in fade-in slide-in-from-top-2">
                <div className="pb-3 border-b border-border/80">
                  <div className="font-semibold text-white text-xs">{userSession?.name || "Primary Dispatcher"}</div>
                  <div className="text-[11px] text-muted-foreground truncate">{userSession?.email || "dispatcher@rushdispatch.com"}</div>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-400 border border-blue-500/30 text-[10px] font-semibold">
                      {userSession?.role || "DISPATCHER"}
                    </span>
                    <span className="text-[10px] text-zinc-400">
                      {userSession?.organizationName || "Rush Logistics LLC"}
                    </span>
                  </div>
                </div>

                <div className="py-2 space-y-1 text-xs">
                  <Link
                    href="/settings"
                    onClick={() => setShowProfileMenu(false)}
                    className="block px-2.5 py-1.5 rounded-lg hover:bg-navy-800 text-slate-300 hover:text-white transition-colors"
                  >
                    Organization Settings
                  </Link>
                  <Link
                    href="/login"
                    onClick={() => setShowProfileMenu(false)}
                    className="block px-2.5 py-1.5 rounded-lg hover:bg-navy-800 text-slate-300 hover:text-white transition-colors"
                  >
                    Switch Account / Sign In
                  </Link>
                </div>

                <div className="pt-2 border-t border-border/80">
                  <button
                    onClick={async () => {
                      setShowProfileMenu(false);
                      try {
                        await fetch("/api/auth/logout", { method: "POST" });
                        toast.info("Signed Out", "Your session has ended.");
                        router.push("/login");
                        router.refresh();
                      } catch {
                        router.push("/login");
                      }
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
