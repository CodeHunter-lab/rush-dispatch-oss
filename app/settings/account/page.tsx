"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { KeyRound, Mail, ShieldCheck, ArrowLeft } from "lucide-react";

type Feedback = { kind: "success" | "error"; text: string } | null;

export default function AccountSecurityPage() {
  const [currentEmail, setCurrentEmail] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [emailFeedback, setEmailFeedback] = useState<Feedback>(null);
  const [passwordFeedback, setPasswordFeedback] = useState<Feedback>(null);
  const [needsLogin, setNeedsLogin] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Please sign in before managing your account.");
        return res.json();
      })
      .then((data) => {
        if (active && typeof data.user?.email === "string") {
          setCurrentEmail(data.user.email);
          setNewEmail(data.user.email);
        }
      })
      .catch(() => { if (active) setNeedsLogin(true); });
    return () => { active = false; };
  }, []);

  async function submitEmail(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (emailBusy) return;
    setEmailFeedback(null);
    setEmailBusy(true);
    try {
      const res = await fetch("/api/auth/change-email", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ newEmail, currentPassword: emailPassword }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Could not update email");
      setCurrentEmail(body.email);
      setNewEmail(body.email);
      setEmailPassword("");
      setEmailFeedback({ kind: "success", text: "Your sign-in email was updated." });
    } catch (error: any) {
      setEmailFeedback({ kind: "error", text: error.message || "Email update failed" });
    } finally {
      setEmailBusy(false);
    }
  }

  async function submitPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (passwordBusy) return;
    setPasswordFeedback(null);
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({ kind: "error", text: "The new passwords do not match." });
      return;
    }
    if (newPassword.length < 16 || newPassword.length > 128) {
      setPasswordFeedback({ kind: "error", text: "Use a password or passphrase of 16–128 characters." });
      return;
    }

    setPasswordBusy(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ currentPassword: oldPassword, newPassword }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Could not update password");
      setOldPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordFeedback({
        kind: "success",
        text: "Password updated. Your other signed-in sessions have been invalidated.",
      });
    } catch (error: any) {
      setPasswordFeedback({ kind: "error", text: error.message || "Password update failed" });
    } finally {
      setPasswordBusy(false);
    }
  }

  const fieldClass = "w-full h-10 px-3 rounded-lg bg-navy-950 border border-border text-white text-sm focus:outline-none focus:border-primary";
  const submitClass = "h-10 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 px-5 text-sm font-semibold text-primary-foreground";

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="border-b border-border pb-5">
        <Link href="/settings" className="inline-flex items-center gap-1.5 text-xs text-primary hover:text-highlight mb-3">
          <ArrowLeft className="w-3 h-3" /> Back to Settings
        </Link>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <ShieldCheck className="w-6 h-6 text-primary" /> Account &amp; Security
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Update your own sign-in credentials. Both changes require your current password.
        </p>
      </div>

      {needsLogin ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-200">
          Please <Link href="/login" className="underline font-semibold">sign in</Link> to manage your account.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <form onSubmit={submitEmail} className="rounded-xl border border-border bg-navy-900/60 p-5 space-y-4">
            <h2 className="text-base text-white font-semibold flex items-center gap-2">
              <Mail className="w-4 h-4 text-primary" /> Change sign-in email
            </h2>
            <div className="text-xs text-muted-foreground">
              Current email: <span className="text-white">{currentEmail || "Loading..."}</span>
            </div>
            <label className="block space-y-1.5 text-xs font-medium text-slate-300">
              <span>New email</span>
              <input className={fieldClass} type="email" autoComplete="email" maxLength={254}
                required value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
            </label>
            <label className="block space-y-1.5 text-xs font-medium text-slate-300">
              <span>Current password</span>
              <input className={fieldClass} type="password" autoComplete="current-password" required
                value={emailPassword} onChange={(e) => setEmailPassword(e.target.value)} />
            </label>
            {emailFeedback && <p role="status" className={emailFeedback.kind === "success" ? "text-xs text-emerald-400" : "text-xs text-rose-400"}>{emailFeedback.text}</p>}
            <button type="submit" className={submitClass} disabled={emailBusy || !currentEmail}>
              {emailBusy ? "Updating..." : "Update Email"}
            </button>
          </form>

          <form onSubmit={submitPassword} className="rounded-xl border border-border bg-navy-900/60 p-5 space-y-4">
            <h2 className="text-base text-white font-semibold flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-primary" /> Change password
            </h2>
            <p className="text-xs text-muted-foreground">
              Choose a unique, 16–128 character password or passphrase. Other sessions will be revoked.
            </p>
            <label className="block space-y-1.5 text-xs font-medium text-slate-300">
              <span>Current password</span>
              <input className={fieldClass} type="password" autoComplete="current-password" required
                value={oldPassword} onChange={(e) => setOldPassword(e.target.value)} />
            </label>
            <label className="block space-y-1.5 text-xs font-medium text-slate-300">
              <span>New password</span>
              <input className={fieldClass} type="password" autoComplete="new-password" minLength={16}
                maxLength={128} required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </label>
            <label className="block space-y-1.5 text-xs font-medium text-slate-300">
              <span>Confirm new password</span>
              <input className={fieldClass} type="password" autoComplete="new-password" minLength={16}
                maxLength={128} required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
            </label>
            {passwordFeedback && <p role="status" className={passwordFeedback.kind === "success" ? "text-xs text-emerald-400" : "text-xs text-rose-400"}>{passwordFeedback.text}</p>}
            <button type="submit" className={submitClass} disabled={passwordBusy || !currentEmail}>
              {passwordBusy ? "Updating..." : "Update Password"}
            </button>
          </form>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        For account recovery, contact the system administrator. Never send passwords through email or chat.
      </p>
    </div>
  );
}
