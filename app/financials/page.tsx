"use client";

import React, { useState, useEffect } from "react";
import {
  Receipt,
  DollarSign,
  Plus,
  ArrowUpRight,
  ArrowDownRight,
  CheckCircle,
  Clock,
  AlertTriangle,
  Building2,
  Trash2,
  Search,
  Filter,
  CreditCard,
  Send,
} from "lucide-react";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { formatCurrency } from "@/lib/utils";
import { LoadRecord } from "@/lib/types";

export type InvoiceStatus = "PENDING" | "FACTORING_SUBMITTED" | "PAID" | "OVERDUE";

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  broker: string;
  loadRef: string;
  grossAmount: number;
  factoringFeePct: number;
  netAmount: number;
  status: InvoiceStatus;
  issueDate: string;
  dueDate: string;
  paidDate?: string;
  notes?: string;
}

export default function FinancialsPage() {
  const { toast } = useToast();
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [loads, setLoads] = useState<LoadRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  // Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [invToDelete, setInvToDelete] = useState<InvoiceRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form fields
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [broker, setBroker] = useState("");
  const [selectedLoadId, setSelectedLoadId] = useState("");
  const [grossAmount, setGrossAmount] = useState("2500");
  const [factoringFeePct, setFactoringFeePct] = useState("3.0");
  const [dueDate, setDueDate] = useState("30");
  const [notes, setNotes] = useState("");

  const refreshInvoices = async () => {
    try {
      const [invRes, loadsRes] = await Promise.all([
        fetch("/api/financials/invoices"),
        fetch("/api/loads"),
      ]);

      if (invRes.ok) {
        const raw = await invRes.json();
        const list = Array.isArray(raw) ? raw : raw.invoices || [];
        const mapped: InvoiceRecord[] = list.map((i: any) => {
          const gross = Number(i.amount) || 0;
          const feePct = 3.0;
          const net = Math.round(gross * (1 - feePct / 100) * 100) / 100;
          return {
            id: i.id,
            invoiceNumber: i.invoiceNumber,
            broker: i.customerName,
            loadRef: i.load?.refNumber || (i.loadId ? `Load ${i.loadId.substring(0, 8)}` : "Direct Billing"),
            grossAmount: gross,
            factoringFeePct: feePct,
            netAmount: net,
            status: (i.status as InvoiceStatus) || "PENDING",
            issueDate: i.issueDate,
            dueDate: i.dueDate,
            paidDate: i.paymentDate || undefined,
            notes: i.notes || undefined,
          };
        });
        setInvoices(mapped);
      }

      if (loadsRes.ok) {
        const loadsData = await loadsRes.json();
        setLoads(Array.isArray(loadsData) ? loadsData : loadsData.loads || []);
      }
    } catch (err) {
      console.error("Error loading invoices:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshInvoices();
    const handleStorageChange = () => refreshInvoices();
    window.addEventListener("rush-data-changed", handleStorageChange);
    return () => window.removeEventListener("rush-data-changed", handleStorageChange);
  }, []);

  const handleOpenAddModal = () => {
    const nextNum = invoices.length + 1;
    setInvoiceNumber(`INV-2026-${String(nextNum).padStart(3, "0")}`);
    setBroker("");
    setSelectedLoadId("");
    setGrossAmount("2500");
    setFactoringFeePct("3.0");
    setDueDate("30");
    setNotes("");
    setIsAddModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoiceNumber.trim() || !broker.trim()) {
      toast.error("Invoice number and broker name are required");
      return;
    }

    const gross = parseFloat(grossAmount) || 0;
    const today = new Date();
    const due = new Date();
    due.setDate(today.getDate() + (parseInt(dueDate) || 30));

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/financials/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceNumber: invoiceNumber.trim(),
          customerName: broker.trim(),
          loadId: selectedLoadId || null,
          amount: gross,
          issueDate: today.toISOString().split("T")[0],
          dueDate: due.toISOString().split("T")[0],
          status: "PENDING",
          notes: notes.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to create invoice");
      }

      window.dispatchEvent(new Event("rush-data-changed"));
      setIsSubmitting(false);
      setIsAddModalOpen(false);
      toast.success(`Invoice ${data.invoiceNumber} created successfully`);
      refreshInvoices();
    } catch (err: any) {
      toast.error("Invoice Creation Failed", err?.message || "Could not save invoice.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMarkPaid = async (inv: InvoiceRecord) => {
    const today = new Date().toISOString().split("T")[0];
    try {
      const res = await fetch(`/api/financials/invoices/${inv.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PAID", paymentDate: today }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to mark invoice as paid");
      }

      // Record corresponding transaction
      await fetch("/api/financials/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceId: inv.id,
          type: "REVENUE",
          category: "FREIGHT_PAYMENT",
          amount: inv.netAmount,
          description: `Settlement for Invoice #${inv.invoiceNumber} (${inv.broker})`,
          transactionDate: today,
        }),
      });

      window.dispatchEvent(new Event("rush-data-changed"));
      toast.success(`Invoice ${inv.invoiceNumber} settled & marked as PAID`);
      refreshInvoices();
    } catch (err: any) {
      toast.error("Update Failed", err?.message || "Could not mark as paid.");
    }
  };

  const handleSubmitFactoring = async (inv: InvoiceRecord) => {
    try {
      const res = await fetch(`/api/financials/invoices/${inv.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "FACTORING_SUBMITTED" }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to submit for factoring");
      }
      window.dispatchEvent(new Event("rush-data-changed"));
      toast.info(`Invoice ${inv.invoiceNumber} submitted for factoring settlement`);
      refreshInvoices();
    } catch (err: any) {
      toast.error("Factoring Submission Failed", err?.message || "Could not update status.");
    }
  };

  const handleDelete = async () => {
    if (!invToDelete) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/financials/invoices/${invToDelete.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to delete invoice");
      }
      window.dispatchEvent(new Event("rush-data-changed"));
      toast.success(`Invoice ${invToDelete.invoiceNumber} removed from ledger`);
      setInvToDelete(null);
      refreshInvoices();
    } catch (err: any) {
      toast.error("Deletion Failed", err?.message || "Could not delete invoice.");
    } finally {
      setIsDeleting(false);
    }
  };

  // KPIs
  const totalInvoicedGross = invoices.reduce((sum, i) => sum + i.grossAmount, 0);
  const totalPaidRevenue = invoices
    .filter((i) => i.status === "PAID")
    .reduce((sum, i) => sum + i.netAmount, 0);
  const totalOutstanding = invoices
    .filter((i) => i.status === "PENDING" || i.status === "FACTORING_SUBMITTED" || i.status === "OVERDUE")
    .reduce((sum, i) => sum + i.grossAmount, 0);

  const filteredInvoices = invoices.filter((inv) => {
    const matchesStatus = statusFilter === "ALL" || inv.status === statusFilter;
    const matchesSearch =
      inv.invoiceNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      inv.broker.toLowerCase().includes(searchTerm.toLowerCase()) ||
      inv.loadRef.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (inv.notes && inv.notes.toLowerCase().includes(searchTerm.toLowerCase()));
    return matchesStatus && matchesSearch;
  });

  const getStatusBadge = (st: InvoiceStatus) => {
    switch (st) {
      case "PAID":
        return "bg-emerald-500/15 text-emerald-400 border-emerald-500/30";
      case "FACTORING_SUBMITTED":
        return "bg-primary/15 text-primary border-primary/30";
      case "PENDING":
        return "bg-amber-500/15 text-amber-400 border-amber-500/30";
      case "OVERDUE":
        return "bg-rose-500/15 text-rose-400 border-rose-500/30";
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">Invoices & Financial Ledger</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
              Module 15
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Track invoice statuses, factoring settlements, payment reconciliation, and net carrier receivables.
          </p>
        </div>

        <button
          onClick={handleOpenAddModal}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Create Invoice</span>
        </button>
      </div>

      {/* Financial KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-border bg-navy-900/40 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Total Gross Invoiced</span>
            <Receipt className="w-4 h-4 text-primary" />
          </div>
          <div className="text-2xl font-bold text-white">{formatCurrency(totalInvoicedGross)}</div>
          <div className="text-[11px] text-zinc-400">{invoices.length} total recorded billing items</div>
        </div>

        <div className="rounded-xl border border-border bg-navy-900/40 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Settled & Paid Revenue</span>
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-emerald-400">{formatCurrency(totalPaidRevenue)}</div>
          <div className="text-[11px] text-emerald-500/80">Funds cleared in motor carrier bank</div>
        </div>

        <div className="rounded-xl border border-border bg-navy-900/40 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Outstanding Receivables</span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-amber-400">{formatCurrency(totalOutstanding)}</div>
          <div className="text-[11px] text-zinc-400">In factoring pipeline or broker review</div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by invoice #, broker name, load #, or notes..."
            className="w-full h-9 pl-9 pr-4 rounded-lg bg-navy-950 border border-border text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:border-primary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {["ALL", "PENDING", "FACTORING_SUBMITTED", "PAID", "OVERDUE"].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                statusFilter === st
                  ? "bg-primary text-primary-foreground"
                  : "bg-navy-900 border border-border text-zinc-300 hover:text-white"
              }`}
            >
              {st === "ALL" ? "All Invoices" : st.replace("_", " ")}
            </button>
          ))}
        </div>
      </div>

      {/* Invoices Table */}
      {loading ? (
        <TableSkeleton rows={5} />
      ) : filteredInvoices.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-navy-900/30 p-12 text-center">
          <Receipt className="w-10 h-10 text-zinc-500 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-white">No invoices found</h3>
          <p className="text-xs text-zinc-400 mt-1 max-w-sm mx-auto">
            Generate your first invoice for a completed freight delivery to track payment and factoring reconciliation.
          </p>
          <button
            onClick={handleOpenAddModal}
            className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Draft Invoice</span>
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-navy-900/40 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-navy-950/80 border-b border-border text-zinc-400 font-semibold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-3 px-4">Invoice #</th>
                  <th className="py-3 px-4">Broker / Customer</th>
                  <th className="py-3 px-4">Load Reference</th>
                  <th className="py-3 px-4">Gross Rate</th>
                  <th className="py-3 px-4">Net (After Factoring)</th>
                  <th className="py-3 px-4">Due Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-navy-800/30 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-white">
                      {inv.invoiceNumber}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-white flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-zinc-400" />
                        <span>{inv.broker}</span>
                      </div>
                      {inv.notes && <div className="text-[11px] text-zinc-400 line-clamp-1">{inv.notes}</div>}
                    </td>
                    <td className="py-3 px-4 font-mono text-primary">
                      {inv.loadRef}
                    </td>
                    <td className="py-3 px-4 font-semibold text-white">
                      {formatCurrency(inv.grossAmount)}
                    </td>
                    <td className="py-3 px-4 font-semibold text-emerald-400">
                      <div>{formatCurrency(inv.netAmount)}</div>
                      <div className="text-[10px] text-zinc-500">({inv.factoringFeePct}% fee)</div>
                    </td>
                    <td className="py-3 px-4 text-zinc-400 whitespace-nowrap">
                      <div>{inv.dueDate}</div>
                      {inv.paidDate && (
                        <div className="text-[10px] text-emerald-400">Paid: {inv.paidDate}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${getStatusBadge(inv.status)}`}>
                        {inv.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        {inv.status !== "PAID" && (
                          <button
                            onClick={() => handleMarkPaid(inv)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-[11px] font-medium border border-emerald-500/30 transition-colors"
                            title="Mark as Paid"
                          >
                            <CheckCircle className="w-3.5 h-3.5" />
                            <span>Mark Paid</span>
                          </button>
                        )}
                        {inv.status === "PENDING" && (
                          <button
                            onClick={() => handleSubmitFactoring(inv)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-primary/10 hover:bg-primary-hover/20 text-highlight text-[11px] font-medium border border-primary/30 transition-colors"
                            title="Submit to Factoring"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Factor</span>
                          </button>
                        )}
                        <button
                          onClick={() => setInvToDelete(inv)}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                          title="Delete Invoice"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Invoice Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Create Freight Invoice"
        description="Draft and log a carrier invoice for factoring or direct broker settlement."
        icon={<Receipt className="w-5 h-5 text-primary" />}
        footer={
          <div className="flex justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => setIsAddModalOpen(false)}
              className="px-3 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 text-zinc-300 text-xs font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="create-invoice-form"
              disabled={isSubmitting}
              className="px-4 py-1.5 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs font-semibold shadow-sm transition-colors"
            >
              {isSubmitting ? "Generating..." : "Save Invoice"}
            </button>
          </div>
        }
      >
        <form id="create-invoice-form" onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-zinc-300 font-medium mb-1">Invoice Number *</label>
              <input
                type="text"
                required
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary font-mono"
              />
            </div>
            <div>
              <label className="block text-zinc-300 font-medium mb-1">Link to Load (Optional)</label>
              <select
                value={selectedLoadId}
                onChange={(e) => {
                  setSelectedLoadId(e.target.value);
                  const found = loads.find((l) => l.id === e.target.value);
                  if (found) {
                    setBroker(found.brokerageCompany);
                    setGrossAmount(String(found.finalRate || found.offeredRate));
                  }
                }}
                className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
              >
                <option value="">Direct Entry (No Load)</option>
                {loads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.refNumber} ({l.originCity} → {l.destinationCity})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-zinc-300 font-medium mb-1">Freight Broker / Shipper Name *</label>
            <input
              type="text"
              required
              placeholder="e.g. C.H. Robinson, Echo, Coyote, TQL"
              value={broker}
              onChange={(e) => setBroker(e.target.value)}
              className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-zinc-300 font-medium mb-1">Gross Amount ($) *</label>
              <input
                type="number"
                step="50"
                required
                value={grossAmount}
                onChange={(e) => setGrossAmount(e.target.value)}
                className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary font-semibold text-emerald-400"
              />
            </div>
            <div>
              <label className="block text-zinc-300 font-medium mb-1">Factoring Fee %</label>
              <input
                type="number"
                step="0.5"
                value={factoringFeePct}
                onChange={(e) => setFactoringFeePct(e.target.value)}
                className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-zinc-300 font-medium mb-1">Payment Term (Days)</label>
              <select
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
              >
                <option value="1">1 Day (QuickPay)</option>
                <option value="7">7 Days</option>
                <option value="15">15 Days</option>
                <option value="30">30 Days (Net 30)</option>
              </select>
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-navy-950 border border-navy-800 text-[11px] text-zinc-400 space-y-1">
            <div className="flex justify-between">
              <span>Estimated Net Settlement:</span>
              <span className="font-bold text-white">
                {formatCurrency(
                  (parseFloat(grossAmount) || 0) * (1 - (parseFloat(factoringFeePct) || 0) / 100)
                )}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-zinc-300 font-medium mb-1">Invoice Notes</label>
            <textarea
              rows={2}
              placeholder="e.g. Includes $150 approved detention fee. BOL attached."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full p-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
            />
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(invToDelete)}
        onClose={() => setInvToDelete(null)}
        onConfirm={handleDelete}
        title="Delete Invoice"
        description={`Are you sure you want to delete "${invToDelete?.invoiceNumber}" (${invToDelete?.broker})? This will remove the transaction record from your ledger.`}
        confirmLabel="Delete Invoice"
        variant="danger"
        loading={isDeleting}
      />
    </div>
  );
}
