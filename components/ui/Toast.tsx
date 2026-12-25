"use client";

import React, { createContext, useContext, useState, useCallback, useId } from "react";
import { CheckCircle2, AlertTriangle, AlertCircle, Info, X } from "lucide-react";

export type ToastType = "success" | "error" | "warning" | "info";

export interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
  action?: {
    label: string;
    onClick: () => void;
  };
}

interface ToastContextType {
  toast: {
    success: (title: string, message?: string, options?: Partial<ToastItem>) => void;
    error: (title: string, message?: string, options?: Partial<ToastItem>) => void;
    warning: (title: string, message?: string, options?: Partial<ToastItem>) => void;
    info: (title: string, message?: string, options?: Partial<ToastItem>) => void;
  };
  removeToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (type: ToastType, title: string, message?: string, options?: Partial<ToastItem>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const duration = options?.duration ?? (type === "error" ? 6000 : 4000);

      const newToast: ToastItem = {
        id,
        type,
        title,
        message,
        duration,
        ...options,
      };

      setToasts((prev) => {
        // Prevent flood: max 5 active toasts
        const filtered = prev.slice(-4);
        return [...filtered, newToast];
      });

      if (duration > 0) {
        setTimeout(() => {
          removeToast(id);
        }, duration);
      }
    },
    [removeToast]
  );

  const toast = {
    success: (title: string, message?: string, options?: Partial<ToastItem>) =>
      addToast("success", title, message, options),
    error: (title: string, message?: string, options?: Partial<ToastItem>) =>
      addToast("error", title, message, options),
    warning: (title: string, message?: string, options?: Partial<ToastItem>) =>
      addToast("warning", title, message, options),
    info: (title: string, message?: string, options?: Partial<ToastItem>) =>
      addToast("info", title, message, options),
  };

  return (
    <ToastContext.Provider value={{ toast, removeToast }}>
      {children}
      {/* Toast Container */}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      >
        {toasts.map((item) => (
          <ToastCard key={item.id} item={item} onDismiss={() => removeToast(item.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
}

const ToastCard: React.FC<{ item: ToastItem; onDismiss: () => void }> = ({ item, onDismiss }) => {
  const icons = {
    success: <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />,
    error: <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />,
    warning: <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />,
    info: <Info className="w-4 h-4 text-blue-400 shrink-0" />,
  };

  const borders = {
    success: "border-emerald-500/30 bg-navy-900/95 text-emerald-300",
    error: "border-rose-500/30 bg-navy-900/95 text-rose-300",
    warning: "border-amber-500/30 bg-navy-900/95 text-amber-300",
    info: "border-blue-500/30 bg-navy-900/95 text-blue-300",
  };

  return (
    <div
      role="alert"
      className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border shadow-2xl backdrop-blur-md transition-all duration-200 animate-in fade-in slide-in-from-bottom-2 ${borders[item.type]}`}
    >
      <div className="mt-0.5">{icons[item.type]}</div>
      <div className="flex-1 min-w-0">
        <h4 className="text-xs font-bold text-white tracking-tight">{item.title}</h4>
        {item.message && (
          <p className="mt-0.5 text-xs text-slate-300 leading-relaxed break-words">{item.message}</p>
        )}
        {item.action && (
          <button
            onClick={() => {
              item.action?.onClick();
              onDismiss();
            }}
            className="mt-2 text-xs font-semibold underline hover:text-white transition-colors"
          >
            {item.action.label}
          </button>
        )}
      </div>
      <button
        onClick={onDismiss}
        aria-label="Close notification"
        className="text-zinc-400 hover:text-white p-1 rounded-md transition-colors"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
