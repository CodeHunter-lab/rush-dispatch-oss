"use client";

import React, { useState, useEffect } from "react";
import {
  Building2,
  Plus,
  Phone,
  Mail,
  Star,
  Search,
  User,
  Trash2,
  Edit2,
  ShieldCheck,
} from "lucide-react";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";

interface BrokerContact {
  id: string;
  name: string;
  company: string;
  role: string;
  email?: string;
  phone?: string;
  rating: number;
  notes?: string;
}

export default function ContactsPage() {
  const { toast } = useToast();
  const [contacts, setContacts] = useState<BrokerContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<BrokerContact | null>(null);
  const [contactToDelete, setContactToDelete] = useState<BrokerContact | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Form states
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("Freight Broker Rep");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [rating, setRating] = useState("5");
  const [notes, setNotes] = useState("");

  const refreshContacts = async () => {
    try {
      const res = await fetch("/api/contacts");
      if (res.ok) {
        const data = await res.json();
        setContacts(Array.isArray(data) ? data : data.contacts || []);
      }
    } catch (err) {
      console.error("Error fetching contacts:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshContacts();
    const handleStorageChange = () => refreshContacts();
    window.addEventListener("rush-data-changed", handleStorageChange);
    return () => window.removeEventListener("rush-data-changed", handleStorageChange);
  }, []);

  const openAddModal = () => {
    setEditingContact(null);
    setName("");
    setCompany("");
    setRole("Freight Broker Rep");
    setEmail("");
    setPhone("");
    setRating("5");
    setNotes("");
    setIsModalOpen(true);
  };

  const openEditModal = (contact: BrokerContact) => {
    setEditingContact(contact);
    setName(contact.name);
    setCompany(contact.company);
    setRole(contact.role);
    setEmail(contact.email || "");
    setPhone(contact.phone || "");
    setRating(contact.rating.toString());
    setNotes(contact.notes || "");
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !company.trim()) {
      toast.error("Required Fields Missing", "Contact name and brokerage company are required.");
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        company: company.trim(),
        role: role.trim() || "Broker Rep",
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        rating: parseInt(rating, 10) || 5,
        notes: notes.trim() || undefined,
      };

      if (editingContact) {
        const res = await fetch(`/api/contacts/${editingContact.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to update contact");
        toast.success("Contact Updated", `${name.trim()} (${company.trim()}) updated.`);
      } else {
        const res = await fetch("/api/contacts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to create contact");
        toast.success("Contact Saved", `${name.trim()} added to Broker Directory.`);
      }

      window.dispatchEvent(new Event("rush-data-changed"));
      setIsModalOpen(false);
      refreshContacts();
    } catch (err: any) {
      toast.error("Operation Failed", err?.message || "Could not save contact.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteContact = async () => {
    if (!contactToDelete) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/contacts/${contactToDelete.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to delete contact");
      }
      toast.success("Contact Removed", `${contactToDelete.name} has been deleted.`);
      setContactToDelete(null);
      window.dispatchEvent(new Event("rush-data-changed"));
      refreshContacts();
    } catch (err: any) {
      toast.error("Deletion Failed", err?.message || "Could not delete contact.");
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredContacts = contacts.filter(
    (c) =>
      c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.company.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.role.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">Broker & Freight Contact CRM</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
              Module 14
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Maintain trusted brokerages, broker reps, payment reliability ratings, and direct contact records.
          </p>
        </div>

        <button
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold shadow-md shadow-blue-600/20 transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Broker Contact</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search by broker name, company, role..."
          className="w-full h-9 pl-9 pr-4 rounded-lg bg-navy-950 border border-border text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:border-primary"
        />
      </div>

      {/* Contacts Grid */}
      {loading ? (
        <CardSkeleton count={3} />
      ) : filteredContacts.length === 0 ? (
        <EmptyState
          icon={Building2}
          title={searchTerm ? "No Contacts Matched" : "No Contacts Saved"}
          description={
            searchTerm
              ? `No broker contacts matched "${searchTerm}".`
              : "Store direct broker reps, phone numbers, and payment feedback."
          }
          actionLabel={searchTerm ? "Clear Search" : "Add First Contact"}
          onAction={() => {
            if (searchTerm) {
              setSearchTerm("");
            } else {
              openAddModal();
            }
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredContacts.map((contact) => (
            <div
              key={contact.id}
              className="rounded-xl border border-border bg-navy-900/40 p-4 space-y-3 hover:border-primary/40 transition-all flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-white text-sm">{contact.name}</h3>
                    <div className="text-xs text-primary font-medium">{contact.company}</div>
                  </div>
                  <div className="flex items-center gap-1 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20 text-amber-400 text-xs font-bold">
                    <Star className="w-3 h-3 fill-amber-400" />
                    <span>{contact.rating}.0</span>
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-navy-950 border border-navy-800 text-xs space-y-1.5">
                  <div className="text-zinc-400">
                    <span className="font-medium text-slate-300">Role: </span>
                    <span>{contact.role}</span>
                  </div>
                  {contact.phone && (
                    <div className="flex items-center gap-2 text-zinc-300">
                      <Phone className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span>{contact.phone}</span>
                    </div>
                  )}
                  {contact.email && (
                    <div className="flex items-center gap-2 text-zinc-400">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{contact.email}</span>
                    </div>
                  )}
                </div>

                {contact.notes && (
                  <p className="text-[11px] text-zinc-400 italic bg-navy-950/40 p-2 rounded border border-navy-800/60">
                    "{contact.notes}"
                  </p>
                )}
              </div>

              {/* Card Footer Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border/60">
                <button
                  onClick={() => openEditModal(contact)}
                  className="p-1.5 rounded hover:bg-navy-800 text-primary hover:text-highlight transition-colors cursor-pointer"
                  title="Edit Contact"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setContactToDelete(contact)}
                  className="p-1.5 rounded hover:bg-rose-500/20 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                  title="Delete Contact"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Contact Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingContact ? `Edit Contact: ${editingContact.name}` : "Add Broker Contact"}
        description="Store broker rep contact info, freight brokerage details, and payment notes."
        icon={<Building2 className="w-5 h-5 text-primary" />}
        footer={
          <>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 rounded-lg bg-navy-800 hover:bg-navy-700 disabled:opacity-50 text-slate-300 text-xs font-semibold transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleSubmit}
              className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs font-semibold shadow-md shadow-blue-600/20 flex items-center gap-2 transition-all cursor-pointer"
            >
              {isSubmitting && (
                <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              )}
              <span>{isSubmitting ? "Saving..." : editingContact ? "Save Changes" : "Add Contact"}</span>
            </button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Contact Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Jason Miller"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Brokerage Company *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. C.H. Robinson, TQL, Echo"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Role / Title
              </label>
              <input
                type="text"
                placeholder="e.g. Carrier Sales Rep"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Reliability Rating
              </label>
              <select
                value={rating}
                onChange={(e) => setRating(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              >
                <option value="5">5 - Excellent (Always quick pay, reliable)</option>
                <option value="4">4 - Good (Prompt communications)</option>
                <option value="3">3 - Average (Standard 30-day terms)</option>
                <option value="2">2 - Caution (Slow to answer detention claims)</option>
                <option value="1">1 - High Risk (Payment disputes recorded)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Direct Phone
              </label>
              <input
                type="tel"
                placeholder="(800) 555-0199"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Email Address
              </label>
              <input
                type="email"
                placeholder="rep@brokerage.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Broker / Payment Notes
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Rate negotiation flexibility, quick pay terms, preferred lanes..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full p-2.5 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
            />
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(contactToDelete)}
        onClose={() => setContactToDelete(null)}
        onConfirm={handleDeleteContact}
        title="Delete Broker Contact?"
        description={`Are you sure you want to delete ${contactToDelete?.name} (${contactToDelete?.company}) from your address book?`}
        confirmLabel="Delete Contact"
        cancelLabel="Keep Contact"
        variant="danger"
        loading={isDeleting}
      />
    </div>
  );
}
