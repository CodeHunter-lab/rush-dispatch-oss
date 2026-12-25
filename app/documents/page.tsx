"use client";

import React, { useState, useEffect } from "react";
import {
  FileBox,
  Upload,
  ShieldCheck,
  AlertCircle,
  FileText,
  Search,
  Plus,
  Trash2,
  CheckCircle,
  Clock,
  ExternalLink,
  Download,
  Filter,
} from "lucide-react";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";

export type DocumentCategory =
  | "RATE_CON"
  | "BOL"
  | "POD"
  | "INVOICE"
  | "CARRIER_PACKET"
  | "FUEL_RECEIPT"
  | "INSURANCE";

export interface DispatchDocument {
  id: string;
  title: string;
  category: DocumentCategory;
  loadRef?: string;
  truckNumber?: string;
  uploadedAt: string;
  fileSize: string;
  verified: boolean;
  notes?: string;
}

export default function DocumentsPage() {
  const { toast } = useToast();
  const [documents, setDocuments] = useState<DispatchDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");

  // Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [docToDelete, setDocToDelete] = useState<DispatchDocument | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form fields
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<DocumentCategory>("RATE_CON");
  const [loadRef, setLoadRef] = useState("");
  const [truckNumber, setTruckNumber] = useState("");
  const [verified, setVerified] = useState(true);
  const [notes, setNotes] = useState("");

  const refreshDocuments = async () => {
    try {
      const res = await fetch("/api/documents");
      if (res.ok) {
        const data = await res.json();
        const rawDocs = Array.isArray(data) ? data : data.documents || [];
        const mapped: DispatchDocument[] = rawDocs.map((d: any) => ({
          id: d.id,
          title: d.title,
          category: (d.category as DocumentCategory) || "RATE_CON",
          loadRef: d.load?.refNumber || d.loadRef || undefined,
          truckNumber: d.truck?.unitNumber || d.truckNumber || undefined,
          uploadedAt: d.createdAt ? new Date(d.createdAt).toISOString().replace("T", " ").substring(0, 16) : new Date().toISOString().substring(0, 16),
          fileSize: d.fileSize ? `${Math.round(d.fileSize / 1024)} KB` : "250 KB",
          verified: d.verificationStatus === "VERIFIED",
          notes: d.notes || undefined,
        }));
        setDocuments(mapped);
      }
    } catch (err) {
      console.error("Failed to load documents:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshDocuments();
    const handleStorageChange = () => refreshDocuments();
    window.addEventListener("rush-data-changed", handleStorageChange);
    return () => window.removeEventListener("rush-data-changed", handleStorageChange);
  }, []);

  const handleOpenAddModal = () => {
    setSelectedFile(null);
    setTitle("");
    setCategory("RATE_CON");
    setLoadRef("");
    setTruckNumber("");
    setVerified(true);
    setNotes("");
    setIsAddModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !selectedFile) {
      toast.error("Document title or file is required");
      return;
    }

    setIsSubmitting(true);
    try {
      let res: Response;

      if (selectedFile) {
        // Multipart file upload via /api/documents/upload
        const fd = new FormData();
        fd.append("file", selectedFile);
        fd.append("title", title.trim() || selectedFile.name);
        fd.append("category", category);
        fd.append("verificationStatus", verified ? "VERIFIED" : "UNVERIFIED");
        if (notes.trim()) fd.append("notes", notes.trim());
        if (loadRef.trim()) fd.append("loadId", loadRef.trim());
        if (truckNumber.trim()) fd.append("truckId", truckNumber.trim());

        res = await fetch("/api/documents/upload", {
          method: "POST",
          body: fd,
        });
      } else {
        // Metadata-only creation via /api/documents
        res = await fetch("/api/documents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: title.trim(),
            category,
            verificationStatus: verified ? "VERIFIED" : "UNVERIFIED",
            notes: notes.trim() || undefined,
          }),
        });
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save document");
      }

      window.dispatchEvent(new Event("rush-data-changed"));
      setIsAddModalOpen(false);
      toast.success(`Document "${data.title || title}" uploaded successfully`);
      refreshDocuments();
    } catch (err: any) {
      toast.error("Upload Failed", err?.message || "Could not save document record.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleVerification = async (doc: DispatchDocument) => {
    const nextStatus = doc.verified ? "UNVERIFIED" : "VERIFIED";

    try {
      const res = await fetch(`/api/documents/${doc.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verificationStatus: nextStatus }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to update verification status");
      }

      window.dispatchEvent(new Event("rush-data-changed"));
      if (nextStatus === "VERIFIED") {
        toast.success(`"${doc.title}" marked as verified`);
      } else {
        toast.info(`"${doc.title}" marked as pending verification`);
      }
      refreshDocuments();
    } catch (err: any) {
      toast.error("Update Failed", err?.message || "Could not toggle verification.");
    }
  };

  const handleDelete = async () => {
    if (!docToDelete) return;
    setIsDeleting(true);

    try {
      const res = await fetch(`/api/documents/${docToDelete.id}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to delete document");
      }

      window.dispatchEvent(new Event("rush-data-changed"));
      toast.success(`Document "${docToDelete.title}" removed`);
      setDocToDelete(null);
      refreshDocuments();
    } catch (err: any) {
      toast.error("Deletion Failed", err?.message || "Could not delete document.");
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredDocuments = documents.filter((doc) => {
    const matchesCategory = categoryFilter === "ALL" || doc.category === categoryFilter;
    const matchesSearch =
      doc.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (doc.loadRef && doc.loadRef.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (doc.truckNumber && doc.truckNumber.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (doc.notes && doc.notes.toLowerCase().includes(searchTerm.toLowerCase()));
    return matchesCategory && matchesSearch;
  });

  const getCategoryBadge = (cat: DocumentCategory) => {
    switch (cat) {
      case "RATE_CON":
        return "bg-primary/15 text-primary border-primary/30";
      case "BOL":
        return "bg-amber-500/15 text-amber-400 border-amber-500/30";
      case "POD":
        return "bg-emerald-500/15 text-emerald-400 border-emerald-500/30";
      case "INVOICE":
        return "bg-purple-500/15 text-purple-400 border-purple-500/30";
      case "CARRIER_PACKET":
        return "bg-cyan-500/15 text-cyan-400 border-cyan-500/30";
      case "INSURANCE":
        return "bg-indigo-500/15 text-indigo-400 border-indigo-500/30";
      case "FUEL_RECEIPT":
        return "bg-rose-500/15 text-rose-400 border-rose-500/30";
      default:
        return "bg-zinc-500/15 text-zinc-400 border-zinc-500/30";
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">Documents & Proof of Delivery (POD)</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
              Module 13
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Store signed Rate Confirmations, Bills of Lading (BOL), Clean Proofs of Delivery (POD), and carrier packets.
          </p>
        </div>

        <button
          onClick={handleOpenAddModal}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold shadow-sm transition-colors"
        >
          <Upload className="w-4 h-4" />
          <span>Upload Document</span>
        </button>
      </div>

      {/* Document Architecture Notice */}
      <div className="rounded-xl border border-primary/30 bg-primary/10 p-3.5 text-xs text-highlight flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-primary shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold block text-white">Database-Backed Document Metadata & Verification Audit Trail</span>
          <span className="text-[11px] text-zinc-300">
            Document metadata, verification statuses, and load associations are actively persisted to the database.
            Binary PDF / image blob storage is scheduled for Phase 6.
          </span>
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
            placeholder="Search documents by filename, load #, truck #, or notes..."
            className="w-full h-9 pl-9 pr-4 rounded-lg bg-navy-950 border border-border text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:border-primary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {["ALL", "RATE_CON", "BOL", "POD", "CARRIER_PACKET", "INSURANCE", "FUEL_RECEIPT"].map((cat) => (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                categoryFilter === cat
                  ? "bg-primary text-primary-foreground"
                  : "bg-navy-900 border border-border text-zinc-300 hover:text-white"
              }`}
            >
              {cat === "ALL" ? "All Files" : cat.replace("_", " ")}
            </button>
          ))}
        </div>
      </div>

      {/* Documents Grid / Table */}
      {loading ? (
        <TableSkeleton rows={5} />
      ) : filteredDocuments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-navy-900/30 p-12 text-center">
          <FileBox className="w-10 h-10 text-zinc-500 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-white">No documents match your query</h3>
          <p className="text-xs text-zinc-400 mt-1 max-w-sm mx-auto">
            Upload signed rate confirmations, Bills of Lading, or delivery stamps to link them with loads.
          </p>
          <button
            onClick={handleOpenAddModal}
            className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Upload First Document</span>
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-navy-900/40 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-navy-950/80 border-b border-border text-zinc-400 font-semibold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-3 px-4">Document File</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Associated Record</th>
                  <th className="py-3 px-4">Uploaded</th>
                  <th className="py-3 px-4">Verification</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredDocuments.map((doc) => (
                  <tr key={doc.id} className="hover:bg-navy-800/30 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-navy-950 border border-border flex items-center justify-center text-primary shrink-0">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="font-semibold text-white">{doc.title}</div>
                          {doc.notes && <div className="text-[11px] text-zinc-400 line-clamp-1">{doc.notes}</div>}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getCategoryBadge(doc.category)}`}>
                        {doc.category.replace("_", " ")}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="space-y-0.5">
                        {doc.loadRef && (
                          <span className="inline-block px-1.5 py-0.5 rounded bg-primary/10 text-highlight font-mono text-[10px] mr-1.5">
                            Load: {doc.loadRef}
                          </span>
                        )}
                        {doc.truckNumber && (
                          <span className="inline-block px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 font-mono text-[10px]">
                            Unit #{doc.truckNumber}
                          </span>
                        )}
                        {!doc.loadRef && !doc.truckNumber && (
                          <span className="text-zinc-500 text-[11px]">General Carrier</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-zinc-400 whitespace-nowrap">
                      <div>{doc.uploadedAt}</div>
                      <div className="text-[10px] text-zinc-500">{doc.fileSize}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <button
                        onClick={() => handleToggleVerification(doc)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                          doc.verified
                            ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25"
                            : "bg-amber-500/15 text-amber-400 border border-amber-500/30 hover:bg-amber-500/25"
                        }`}
                        title="Click to toggle verification status"
                      >
                        {doc.verified ? (
                          <>
                            <CheckCircle className="w-3.5 h-3.5" />
                            <span>Verified</span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-3.5 h-3.5" />
                            <span>Pending Review</span>
                          </>
                        )}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <a
                          href={`/api/documents/${doc.id}/download`}
                          download
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-navy-800 transition-colors"
                          title={`Download ${doc.title}`}
                        >
                          <Download className="w-4 h-4" />
                        </a>
                        <button
                          onClick={() => setDocToDelete(doc)}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                          title="Delete Document"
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

      {/* Upload Document Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Upload Dispatch Document"
        description="Archive rate confirmations, delivery receipts, or carrier compliance records."
        icon={<Upload className="w-5 h-5 text-primary" />}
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
              form="upload-doc-form"
              disabled={isSubmitting}
              className="px-4 py-1.5 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs font-semibold shadow-sm transition-colors"
            >
              {isSubmitting ? "Uploading..." : "Save Document"}
            </button>
          </div>
        }
      >
        <form id="upload-doc-form" onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block text-zinc-300 font-medium mb-1">Select File (PDF, PNG, JPG, TIFF, CSV, TXT — Max 15 MB)</label>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.tiff,.tif,.csv,.txt"
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                setSelectedFile(file);
                if (file && !title) {
                  setTitle(file.name);
                }
              }}
              className="w-full text-xs text-zinc-400 file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-primary/15 file:text-primary hover:file:bg-primary/30 cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-zinc-300 font-medium mb-1">Document Title / Display Name *</label>
            <input
              type="text"
              required
              placeholder="e.g. RateCon_RD8021_Signed.pdf"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-zinc-300 font-medium mb-1">Document Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
              >
                <option value="RATE_CON">Rate Confirmation (Rate Con)</option>
                <option value="BOL">Bill of Lading (BOL)</option>
                <option value="POD">Proof of Delivery (POD)</option>
                <option value="CARRIER_PACKET">Carrier Setup Packet</option>
                <option value="INSURANCE">Insurance Certificate (COI)</option>
                <option value="FUEL_RECEIPT">Fuel Receipt</option>
                <option value="INVOICE">Carrier Invoice</option>
              </select>
            </div>
            <div>
              <label className="block text-zinc-300 font-medium mb-1">Load Reference # (Optional)</label>
              <input
                type="text"
                placeholder="e.g. RD-8021"
                value={loadRef}
                onChange={(e) => setLoadRef(e.target.value)}
                className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
              >
              </input>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-zinc-300 font-medium mb-1">Assigned Unit # (Optional)</label>
              <input
                type="text"
                placeholder="e.g. 101"
                value={truckNumber}
                onChange={(e) => setTruckNumber(e.target.value)}
                className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
              />
            </div>
            <div className="flex items-center gap-2 pt-5">
              <input
                type="checkbox"
                id="doc-verified"
                checked={verified}
                onChange={(e) => setVerified(e.target.checked)}
                className="rounded bg-navy-950 border-border text-blue-600 focus:ring-0"
              />
              <label htmlFor="doc-verified" className="text-zinc-300 cursor-pointer">
                Mark as verified / signed
              </label>
            </div>
          </div>

          <div>
            <label className="block text-zinc-300 font-medium mb-1">Audit Notes</label>
            <textarea
              rows={2}
              placeholder="e.g. Checked signatures, piece count stamps, and dock times."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full p-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
            />
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(docToDelete)}
        onClose={() => setDocToDelete(null)}
        onConfirm={handleDelete}
        title="Delete Document"
        description={`Are you sure you want to delete "${docToDelete?.title}"? This record will be removed from your document repository.`}
        confirmLabel="Delete Document"
        variant="danger"
        loading={isDeleting}
      />
    </div>
  );
}
