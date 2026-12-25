'use client';

import React, { useState } from 'react';
import { ShieldCheck, ArrowRight, AlertCircle, Truck } from 'lucide-react';

export default function StagingAccessPage() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/auth/staging-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Access denied');
      }

      // Staging access granted; navigate to main dashboard or login
      window.location.href = '/login';
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4 text-foreground relative overflow-hidden">
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[280px] bg-primary/10 rounded-full blur-[110px] pointer-events-none" />
      <div className="w-full max-w-md bg-card border border-border rounded-2xl p-8 shadow-2xl relative overflow-hidden z-10">
        <div className="absolute top-0 left-0 right-0 h-1 bg-primary" />

        <div className="flex items-center space-x-3 mb-6">
          <div className="p-2.5 bg-primary/15 border border-primary/30 rounded-lg text-primary">
            <Truck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Rush Dispatch</h1>
            <p className="text-xs text-muted-foreground font-mono">PRIVATE STAGING ENVIRONMENT</p>
          </div>
        </div>

        <div className="mb-6 bg-navy-950 border border-separator p-4 rounded-lg">
          <div className="flex items-start space-x-3">
            <ShieldCheck className="w-5 h-5 text-warning shrink-0 mt-0.5" />
            <div className="text-xs text-muted-foreground space-y-1">
              <p className="font-semibold text-foreground">Restricted Access Environment</p>
              <p>
                This environment is strictly isolated for authorized engineering testing. All actions are logged. Public indexing and unauthorized access are strictly forbidden.
              </p>
            </div>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-destructive/10 border border-destructive/40 rounded-lg flex items-center space-x-2 text-xs text-destructive">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-foreground mb-1.5">
              Staging Gateway Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter staging access password..."
              required
              className="w-full px-3.5 py-2.5 bg-navy-950 border border-border rounded-lg text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary transition-colors"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center space-x-2 py-2.5 px-4 bg-primary hover:bg-primary-hover text-primary-foreground text-sm font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
          >
            <span>{loading ? 'Verifying...' : 'Unlock Staging Environment'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="mt-8 pt-4 border-t border-separator text-center">
          <p className="text-[11px] text-muted-foreground font-mono">
            Rush Dispatch &copy; 2026 &bull; Emerald Command Guard
          </p>
        </div>
      </div>
    </div>
  );
}
