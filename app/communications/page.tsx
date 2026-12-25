"use client";

import React, { useState, useEffect } from "react";
import {
  Mail,
  Inbox,
  Send,
  FileEdit,
  RefreshCw,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Building2,
  Package,
  Shield,
  ShieldCheck,
  ChevronRight,
  ExternalLink,
  Plus,
  Trash2,
  Link as LinkIcon,
  Check,
  X,
  AlertCircle,
  HelpCircle,
  ArrowRight,
  MessageSquare,
} from "lucide-react";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";

interface EmailAccount {
  id: string;
  emailAddress: string;
  displayName: string | null;
  provider: "GMAIL" | "OUTLOOK" | "MOCK";
  status: "CONNECTED" | "DISCONNECTED" | "ERROR" | "REVOKED";
  lastSyncAt: string | null;
  errorMessage: string | null;
  _count?: { messages: number };
}

interface EmailMessage {
  id: string;
  accountId: string;
  providerMessageId: string;
  providerThreadId: string | null;
  folder: "INBOX" | "SENT" | "DRAFTS";
  direction: "INBOUND" | "OUTBOUND";
  fromAddress: string;
  fromName: string | null;
  toAddresses: string;
  ccAddresses: string | null;
  subject: string;
  snippet: string | null;
  bodyText?: string;
  bodyHtml?: string | null;
  receivedAt: string | null;
  sentAt: string | null;
  isRead: boolean;
  deliveryStatus: string;
  replyStatus: string;
  aiSentiment: string | null;
  loadId: string | null;
  contactId: string | null;
  account?: { emailAddress: string; displayName: string | null; provider: string };
  load?: {
    id: string;
    refNumber: string;
    originCity: string;
    originState: string;
    destinationCity: string;
    destinationState: string;
    offeredRate?: number;
    status?: string;
  } | null;
  contact?: { id: string; name: string; company: string; email?: string } | null;
}

export default function BrokerCommunicationsPage() {
  const { toast } = useToast();

  // Accounts state
  const [accounts, setAccounts] = useState<EmailAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");
  const [loadingAccounts, setLoadingAccounts] = useState(true);

  // Messages state
  const [messages, setMessages] = useState<EmailMessage[]>([]);
  const [selectedMessage, setSelectedMessage] = useState<EmailMessage | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  // Filters
  const [activeFolder, setActiveFolder] = useState<"INBOX" | "SENT" | "DRAFTS">("INBOX");
  const [searchTerm, setSearchTerm] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);

  // Connect Modal
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);
  const [connectingProvider, setConnectingProvider] = useState<string | null>(null);

  // Compose / Two-Step Send State
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState("");
  const [composeCc, setComposeCc] = useState("");
  const [composeSubject, setComposeSubject] = useState("");
  const [composeBody, setComposeBody] = useState("");
  const [composeLoadId, setComposeLoadId] = useState("");
  const [composeContactId, setComposeContactId] = useState("");

  // Step 2 Review Dialog State
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [approvalTicket, setApprovalTicket] = useState<string | null>(null);
  const [isRequestingApproval, setIsRequestingApproval] = useState(false);
  const [isSending, setIsSending] = useState(false);

  // Load available accounts
  const loadAccounts = async () => {
    try {
      const res = await fetch("/api/email/accounts");
      if (res.ok) {
        const data = await res.json();
        setAccounts(data);
        if (data.length > 0 && !selectedAccountId) {
          setSelectedAccountId(data[0].id);
        }
      }
    } catch (err) {
      console.error("Failed to fetch email accounts:", err);
    } finally {
      setLoadingAccounts(false);
    }
  };

  // Load messages
  const loadMessages = async () => {
    setLoadingMessages(true);
    try {
      const params = new URLSearchParams({
        folder: activeFolder,
        limit: "50",
      });
      if (selectedAccountId) params.append("accountId", selectedAccountId);
      if (searchTerm) params.append("search", searchTerm);

      const res = await fetch(`/api/email/messages?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        const msgList: EmailMessage[] = data.messages || [];
        setMessages(msgList);

        // Auto-select first message if none selected
        if (msgList.length > 0 && (!selectedMessage || !msgList.find((m) => m.id === selectedMessage.id))) {
          setSelectedMessage(msgList[0]);
        } else if (msgList.length === 0) {
          setSelectedMessage(null);
        }
      }
    } catch (err) {
      console.error("Failed to load email messages:", err);
    } finally {
      setLoadingMessages(false);
    }
  };

  useEffect(() => {
    loadAccounts();
  }, []);

  useEffect(() => {
    loadMessages();
  }, [activeFolder, selectedAccountId, searchTerm]);

  // Sync runner
  const handleSync = async () => {
    setIsSyncing(true);
    try {
      const res = await fetch("/api/email/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: selectedAccountId || undefined }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Sync failed");
      }

      toast.success(
        `Synchronized ${data.totalNewSynced || 0} new messages`,
        "Broker inbox is up to date."
      );
      loadAccounts();
      loadMessages();
    } catch (err: any) {
      toast.error("Sync Failed", err?.message || "Could not synchronize with provider.");
    } finally {
      setIsSyncing(false);
    }
  };

  // Connect provider
  const handleConnect = async (provider: "GMAIL" | "OUTLOOK" | "MOCK") => {
    setConnectingProvider(provider);
    try {
      const res = await fetch("/api/email/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Connection request failed");
      }

      if (provider === "MOCK") {
        toast.success("Mock Email Account Connected", "Ready for safe development & testing.");
        setIsConnectModalOpen(false);
        await loadAccounts();
        await handleSync();
      } else if (data.authUrl) {
        window.location.href = data.authUrl;
      }
    } catch (err: any) {
      toast.error("Connection Failed", err?.message || "Could not initiate provider authorization.");
    } finally {
      setConnectingProvider(null);
    }
  };

  // Step 1: Request Send Approval
  const handleRequestApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccountId) {
      toast.error("Please connect and select a sender account first.");
      return;
    }
    if (!composeTo.trim()) {
      toast.error("Recipient email address is required.");
      return;
    }
    if (!composeSubject.trim() || !composeBody.trim()) {
      toast.error("Subject and message body cannot be empty.");
      return;
    }

    setIsRequestingApproval(true);
    try {
      const res = await fetch("/api/email/request-approval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: selectedAccountId,
          toAddresses: composeTo.split(",").map((s) => s.trim()),
          ccAddresses: composeCc ? composeCc.split(",").map((s) => s.trim()) : undefined,
          subject: composeSubject.trim(),
          bodyText: composeBody.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to issue send ticket");
      }

      setApprovalTicket(data.ticket.approvalTicket);
      setIsReviewOpen(true);
    } catch (err: any) {
      toast.error("Review Failed", err?.message || "Could not validate message for review.");
    } finally {
      setIsRequestingApproval(false);
    }
  };

  // Step 2: Confirm Send Execution
  const handleExecuteSend = async () => {
    if (!approvalTicket) return;
    setIsSending(true);

    try {
      const res = await fetch("/api/email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approvalTicket,
          bodyText: composeBody.trim(),
          loadId: composeLoadId || undefined,
          contactId: composeContactId || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Send dispatch failed");
      }

      toast.success(
        "Email Dispatched Successfully",
        `Delivery state: ${data.deliveryStatus} (ID: ${data.providerMessageId})`
      );

      setIsReviewOpen(false);
      setIsComposeOpen(false);
      setApprovalTicket(null);
      setComposeTo("");
      setComposeCc("");
      setComposeSubject("");
      setComposeBody("");
      setActiveFolder("SENT");
      loadMessages();
    } catch (err: any) {
      toast.error("Send Blocked", err?.message || "Could not transmit approved message.");
    } finally {
      setIsSending(false);
    }
  };

  // Mark Read/Unread
  const handleToggleRead = async (msg: EmailMessage) => {
    try {
      await fetch(`/api/email/messages/${msg.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isRead: !msg.isRead }),
      });
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, isRead: !msg.isRead } : m))
      );
      if (selectedMessage?.id === msg.id) {
        setSelectedMessage({ ...selectedMessage, isRead: !msg.isRead });
      }
    } catch (err) {
      console.error("Failed to toggle read status:", err);
    }
  };

  const currentAccount = accounts.find((a) => a.id === selectedAccountId);

  return (
    <div className="space-y-4">
      {/* Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
              <Mail className="w-6 h-6 text-primary" />
              Broker Communications & Inbox
            </h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
              Module 11
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Synchronize broker emails, match rate confirmations to loads, and dispatch verified rate negotiations.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Active Account Pill */}
          {accounts.length > 0 ? (
            <div className="flex items-center gap-2 bg-navy-900 border border-border px-3 py-1.5 rounded-lg text-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                className="bg-transparent text-white font-medium focus:outline-none cursor-pointer"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id} className="bg-navy-950 text-white">
                    {acc.emailAddress} ({acc.provider})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex items-center gap-2 bg-amber-500/10 border border-amber-500/30 px-3 py-1.5 rounded-lg text-xs text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>No Accounts Connected</span>
            </div>
          )}

          {/* Sync Button */}
          <button
            onClick={handleSync}
            disabled={isSyncing || accounts.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 disabled:opacity-50 text-xs font-semibold text-white border border-border shadow-sm transition-colors"
            title="Fetch new messages"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin text-primary" : ""}`} />
            <span>{isSyncing ? "Syncing..." : "Sync"}</span>
          </button>

          {/* Connect Account Button */}
          <button
            onClick={() => setIsConnectModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 text-xs font-semibold text-zinc-300 border border-border transition-colors"
          >
            <LinkIcon className="w-3.5 h-3.5" />
            <span>Connect</span>
          </button>

          {/* Compose Email Button */}
          <button
            onClick={() => {
              setComposeTo("");
              setComposeCc("");
              setComposeSubject("");
              setComposeBody("");
              setIsComposeOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-xs font-semibold text-primary-foreground shadow-sm transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Message</span>
          </button>
        </div>
      </div>

      {/* Safety Banner */}
      <div className="bg-navy-950/80 border border-blue-500/20 rounded-lg p-3 text-xs flex items-center justify-between">
        <div className="flex items-center gap-2.5 text-zinc-300">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            <strong>Two-Step Dispatch Safety Active:</strong> AI messages are strictly drafts. Real sending requires cryptographic approval and explicit dispatcher authorization.
          </span>
        </div>
        <div className="text-[11px] text-zinc-400 font-mono">
          Provider: {currentAccount?.provider || "MOCK"} (Local Safe Sandbox)
        </div>
      </div>

      {/* 3-Column Workspace */}
      <div className="grid grid-cols-12 gap-4 h-[calc(100vh-250px)] min-h-[550px]">
        {/* Left Column: Folders & Filters */}
        <div className="col-span-12 md:col-span-3 lg:col-span-2 bg-navy-950 border border-border rounded-lg p-3 flex flex-col justify-between">
          <div className="space-y-4">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 px-2 mb-2">
                Mailboxes
              </div>
              <div className="space-y-1">
                <button
                  onClick={() => setActiveFolder("INBOX")}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                    activeFolder === "INBOX"
                      ? "bg-primary/15 text-primary border border-primary/30"
                      : "text-zinc-400 hover:text-white hover:bg-navy-900"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Inbox className="w-4 h-4" />
                    <span>Inbox</span>
                  </div>
                  {messages.filter((m) => !m.isRead).length > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-blue-500/20 text-primary">
                      {messages.filter((m) => !m.isRead).length}
                    </span>
                  )}
                </button>

                <button
                  onClick={() => setActiveFolder("SENT")}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                    activeFolder === "SENT"
                      ? "bg-primary/15 text-primary border border-primary/30"
                      : "text-zinc-400 hover:text-white hover:bg-navy-900"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Send className="w-4 h-4" />
                    <span>Sent</span>
                  </div>
                </button>

                <button
                  onClick={() => setActiveFolder("DRAFTS")}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                    activeFolder === "DRAFTS"
                      ? "bg-primary/15 text-primary border border-primary/30"
                      : "text-zinc-400 hover:text-white hover:bg-navy-900"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <FileEdit className="w-4 h-4" />
                    <span>Drafts</span>
                  </div>
                </button>
              </div>
            </div>

            {/* Quick Filter: Unread */}
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 px-2 mb-2">
                Filters
              </div>
              <label className="flex items-center gap-2 px-3 py-1.5 text-xs text-zinc-300 cursor-pointer hover:bg-navy-900 rounded-lg">
                <input
                  type="checkbox"
                  checked={unreadOnly}
                  onChange={(e) => setUnreadOnly(e.target.checked)}
                  className="rounded bg-navy-900 border-border text-blue-600 focus:ring-0"
                />
                <span>Unread Only</span>
              </label>
            </div>
          </div>

          {/* Account Details & Status */}
          <div className="pt-3 border-t border-border/60 text-[11px] text-zinc-400 space-y-1">
            <div className="font-semibold text-zinc-300 truncate">
              {currentAccount?.displayName || currentAccount?.emailAddress || "Disconnected"}
            </div>
            <div className="text-[10px] text-zinc-500">
              Last Sync: {currentAccount?.lastSyncAt ? new Date(currentAccount.lastSyncAt).toLocaleTimeString() : "Never"}
            </div>
          </div>
        </div>

        {/* Center Column: Message List */}
        <div className="col-span-12 md:col-span-4 lg:col-span-4 bg-navy-950 border border-border rounded-lg flex flex-col overflow-hidden">
          {/* Search bar */}
          <div className="p-2.5 border-b border-border bg-navy-900/50">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-zinc-400" />
              <input
                type="text"
                placeholder="Search subject, broker, ref #..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full h-8 pl-8 pr-2.5 rounded bg-navy-950 border border-border text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          {/* Messages list */}
          <div className="flex-1 overflow-y-auto divide-y divide-border/40">
            {loadingMessages ? (
              <div className="p-4">
                <TableSkeleton rows={5} />
              </div>
            ) : messages.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500 space-y-2">
                <Inbox className="w-8 h-8 mx-auto text-zinc-600" />
                <p>No messages in {activeFolder.toLowerCase()}.</p>
                <button
                  onClick={handleSync}
                  className="text-primary hover:underline text-[11px]"
                >
                  Sync mailbox now
                </button>
              </div>
            ) : (
              messages
                .filter((m) => (!unreadOnly ? true : !m.isRead))
                .map((msg) => {
                  const isSelected = selectedMessage?.id === msg.id;
                  return (
                    <div
                      key={msg.id}
                      onClick={() => setSelectedMessage(msg)}
                      className={`p-3 cursor-pointer transition-colors text-xs ${
                        isSelected
                          ? "bg-primary/10 border-l-2 border-l-blue-500"
                          : "hover:bg-navy-900/60"
                      } ${!msg.isRead ? "font-semibold text-white" : "text-zinc-300"}`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="truncate font-medium text-xs text-zinc-200">
                          {msg.fromName || msg.fromAddress}
                        </span>
                        <span className="text-[10px] text-zinc-500 whitespace-nowrap font-normal">
                          {msg.receivedAt ? new Date(msg.receivedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ""}
                        </span>
                      </div>

                      <div className="truncate text-xs font-medium text-zinc-100 mb-1">
                        {msg.subject}
                      </div>

                      <div className="text-[11px] text-zinc-400 line-clamp-2 leading-relaxed">
                        {msg.snippet}
                      </div>

                      <div className="flex items-center gap-1.5 mt-2">
                        {msg.load?.refNumber && (
                          <span className="px-1.5 py-0.5 rounded bg-primary/15 text-primary font-mono text-[9px] border border-primary/30">
                            {msg.load.refNumber}
                          </span>
                        )}
                        {msg.aiSentiment && (
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${
                            msg.aiSentiment === "ACCEPTED"
                              ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                              : msg.aiSentiment === "NEGOTIATING"
                              ? "bg-amber-500/15 text-amber-400 border border-amber-500/30"
                              : msg.aiSentiment === "DECLINED"
                              ? "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                              : "bg-purple-500/15 text-purple-400 border border-purple-500/30"
                          }`}>
                            {msg.aiSentiment}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
            )}
          </div>
        </div>

        {/* Right Column: Message Detail & Response Actions */}
        <div className="col-span-12 md:col-span-5 lg:col-span-6 bg-navy-950 border border-border rounded-lg flex flex-col overflow-hidden">
          {selectedMessage ? (
            <div className="flex-1 flex flex-col h-full">
              {/* Message Header */}
              <div className="p-4 border-b border-border bg-navy-900/40 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-sm font-bold text-white leading-tight">
                    {selectedMessage.subject}
                  </h2>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => handleToggleRead(selectedMessage)}
                      className="px-2 py-1 rounded bg-navy-800 hover:bg-navy-700 text-[10px] text-zinc-300 border border-border"
                    >
                      {selectedMessage.isRead ? "Mark Unread" : "Mark Read"}
                    </button>
                    <button
                      onClick={() => {
                        setComposeTo(selectedMessage.fromAddress);
                        setComposeSubject(`Re: ${selectedMessage.subject}`);
                        setComposeBody(`\n\n--- Original Message ---\n${selectedMessage.bodyText || ""}`);
                        setComposeLoadId(selectedMessage.loadId || "");
                        setComposeContactId(selectedMessage.contactId || "");
                        setIsComposeOpen(true);
                      }}
                      className="px-2.5 py-1 rounded bg-primary hover:bg-primary-hover text-[11px] font-semibold text-primary-foreground shadow-sm flex items-center gap-1"
                    >
                      <Send className="w-3 h-3" />
                      <span>Reply</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between text-xs text-zinc-400 gap-y-1">
                  <div>
                    <span className="font-semibold text-zinc-200">From: </span>
                    <span>{selectedMessage.fromName ? `${selectedMessage.fromName} <${selectedMessage.fromAddress}>` : selectedMessage.fromAddress}</span>
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {selectedMessage.receivedAt ? new Date(selectedMessage.receivedAt).toLocaleString() : ""}
                  </div>
                </div>

                <div className="text-xs text-zinc-400">
                  <span className="font-semibold text-zinc-200">To: </span>
                  <span>{selectedMessage.toAddresses}</span>
                </div>

                {/* Linked Entities Pill Bar */}
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-border/40">
                  {selectedMessage.load ? (
                    <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-navy-900 border border-border text-[11px]">
                      <Package className="w-3 h-3 text-primary" />
                      <span className="text-zinc-300 font-mono font-medium">{selectedMessage.load.refNumber}</span>
                      <span className="text-zinc-500">
                        ({selectedMessage.load.originCity}, {selectedMessage.load.originState} → {selectedMessage.load.destinationCity}, {selectedMessage.load.destinationState})
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-navy-900/60 border border-dashed border-border text-[11px] text-zinc-500">
                      <HelpCircle className="w-3 h-3 text-zinc-500" />
                      <span>No load linked</span>
                    </div>
                  )}

                  {selectedMessage.contact && (
                    <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-navy-900 border border-border text-[11px]">
                      <Building2 className="w-3 h-3 text-amber-400" />
                      <span className="text-zinc-300 font-medium">{selectedMessage.contact.company}</span>
                      <span className="text-zinc-500">({selectedMessage.contact.name})</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Message Body Content */}
              <div className="flex-1 p-4 overflow-y-auto text-xs text-zinc-300 leading-relaxed font-sans whitespace-pre-wrap selection:bg-primary/30">
                {selectedMessage.bodyText || "(No message body content)"}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-zinc-500 space-y-2">
              <Mail className="w-10 h-10 text-zinc-600 mb-2" />
              <p className="font-medium text-zinc-400">No message selected</p>
              <p className="max-w-xs text-[11px]">
                Select an email from the inbox list to read communications or dispatch verified replies.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Connect Account Modal */}
      <Modal
        isOpen={isConnectModalOpen}
        onClose={() => setIsConnectModalOpen(false)}
        title="Connect Broker Email Mailbox"
        description="Link your business email to synchronize rate confirmations, counteroffers, and check-calls."
        icon={<LinkIcon className="w-5 h-5 text-primary" />}
      >
        <div className="space-y-3 py-2 text-xs">
          {/* Mock Provider Option */}
          <div className="p-3.5 rounded-lg border border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10 transition-colors flex items-center justify-between">
            <div className="space-y-1">
              <div className="font-bold text-white flex items-center gap-2">
                <span>Local Mock Provider (Safe Sandbox)</span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400">
                  Recommended for Testing
                </span>
              </div>
              <p className="text-zinc-400 text-[11px]">
                Simulates real broker email interactions (C.H. Robinson, TQL, Coyote) with zero external internet access or real email delivery.
              </p>
            </div>
            <button
              onClick={() => handleConnect("MOCK")}
              disabled={connectingProvider === "MOCK"}
              className="ml-4 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs whitespace-nowrap shadow-sm"
            >
              {connectingProvider === "MOCK" ? "Connecting..." : "Enable Mock"}
            </button>
          </div>

          {/* Gmail Option */}
          <div className="p-3.5 rounded-lg border border-border bg-navy-900/50 hover:bg-navy-900 transition-colors flex items-center justify-between">
            <div className="space-y-1">
              <div className="font-bold text-white flex items-center gap-2">
                <span>Google Workspace / Gmail</span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400">
                  OAuth 2.0 PKCE
                </span>
              </div>
              <p className="text-zinc-400 text-[11px]">
                Official Gmail REST API integration with encrypted token storage. Requires GMAIL_CLIENT_ID configuration.
              </p>
            </div>
            <button
              onClick={() => handleConnect("GMAIL")}
              disabled={connectingProvider === "GMAIL"}
              className="ml-4 px-3 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 text-white font-semibold text-xs whitespace-nowrap border border-border"
            >
              Connect Gmail
            </button>
          </div>

          {/* Microsoft Outlook Option */}
          <div className="p-3.5 rounded-lg border border-border bg-navy-900/50 hover:bg-navy-900 transition-colors flex items-center justify-between">
            <div className="space-y-1">
              <div className="font-bold text-white flex items-center gap-2">
                <span>Microsoft 365 / Outlook</span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400">
                  Microsoft Graph
                </span>
              </div>
              <p className="text-zinc-400 text-[11px]">
                Corporate Outlook mailbox synchronization. Requires MICROSOFT_CLIENT_ID configuration.
              </p>
            </div>
            <button
              onClick={() => handleConnect("OUTLOOK")}
              disabled={connectingProvider === "OUTLOOK"}
              className="ml-4 px-3 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 text-white font-semibold text-xs whitespace-nowrap border border-border"
            >
              Connect Outlook
            </button>
          </div>
        </div>
      </Modal>

      {/* Compose Email Modal */}
      <Modal
        isOpen={isComposeOpen}
        onClose={() => setIsComposeOpen(false)}
        title="Compose Broker Communication"
        description="Draft professional inquiries or negotiation replies with two-step dispatch review."
        icon={<Mail className="w-5 h-5 text-primary" />}
        footer={
          <div className="flex justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => setIsComposeOpen(false)}
              className="px-3 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 text-zinc-300 text-xs font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="broker-compose-form"
              disabled={isRequestingApproval}
              className="px-4 py-1.5 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs font-semibold shadow-sm transition-colors flex items-center gap-1.5"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>{isRequestingApproval ? "Validating..." : "Review for Sending (Step 1)"}</span>
            </button>
          </div>
        }
      >
        <form id="broker-compose-form" onSubmit={handleRequestApproval} className="space-y-3 text-xs">
          <div>
            <label className="block text-zinc-300 font-medium mb-1">To Recipient(s) *</label>
            <input
              type="text"
              required
              placeholder="e.g. broker@freight.com"
              value={composeTo}
              onChange={(e) => setComposeTo(e.target.value)}
              className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="block text-zinc-300 font-medium mb-1">CC (Optional)</label>
            <input
              type="text"
              placeholder="e.g. carrier.dispatch@rushdispatch.com"
              value={composeCc}
              onChange={(e) => setComposeCc(e.target.value)}
              className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="block text-zinc-300 font-medium mb-1">Subject *</label>
            <input
              type="text"
              required
              placeholder="e.g. Rate Inquiry - Load Ref #CHR-884920"
              value={composeSubject}
              onChange={(e) => setComposeSubject(e.target.value)}
              className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="block text-zinc-300 font-medium mb-1">Message Body *</label>
            <textarea
              required
              rows={6}
              placeholder="Type your official message to the freight broker..."
              value={composeBody}
              onChange={(e) => setComposeBody(e.target.value)}
              className="w-full p-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary font-sans"
            />
          </div>
        </form>
      </Modal>

      {/* Mandatory Step 2: Explicit Confirmation Dialog */}
      <Modal
        isOpen={isReviewOpen}
        onClose={() => setIsReviewOpen(false)}
        title="Mandatory Dispatch Confirmation (Step 2)"
        description="Verify recipient and reviewed message details. Real transmissions require explicit human confirmation."
        size="md"
        icon={<ShieldCheck className="w-5 h-5 text-primary" />}
        footer={
          <>
            <button
              type="button"
              disabled={isSending}
              onClick={() => setIsReviewOpen(false)}
              className="px-4 py-2 rounded-lg bg-navy-800 hover:bg-navy-700 disabled:opacity-50 text-slate-300 text-xs font-semibold transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSending}
              onClick={handleExecuteSend}
              className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
            >
              {isSending && (
                <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              )}
              <span>{isSending ? "Sending..." : "Confirm & Send via Provider"}</span>
            </button>
          </>
        }
      >
        <div className="space-y-3 py-2 text-xs">
          <div className="bg-navy-900 border border-border rounded p-2.5 space-y-1">
            <div className="text-zinc-400">
              <strong>Sender:</strong> {currentAccount?.emailAddress}
            </div>
            <div className="text-zinc-400">
              <strong>Recipient:</strong> {composeTo}
            </div>
            {composeCc && (
              <div className="text-zinc-400">
                <strong>CC:</strong> {composeCc}
              </div>
            )}
            <div className="text-zinc-300">
              <strong>Subject:</strong> {composeSubject}
            </div>
          </div>

          <div className="bg-navy-950 border border-border rounded p-2.5 max-h-36 overflow-y-auto text-zinc-300 text-[11px] whitespace-pre-wrap font-sans">
            {composeBody}
          </div>

          <div className="text-[11px] text-amber-400/90 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>Ticket {approvalTicket} expires in 5 minutes. Single-use consumption enforced.</span>
          </div>
        </div>
      </Modal>
    </div>
  );
}
