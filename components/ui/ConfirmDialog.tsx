"use client";

import React from "react";
import { Modal } from "./Modal";
import { AlertTriangle, AlertCircle, HelpCircle } from "lucide-react";

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "primary";
  loading?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm Action",
  cancelLabel = "Cancel",
  variant = "primary",
  loading = false,
}) => {
  const icons = {
    danger: <AlertCircle className="w-5 h-5 text-rose-400" />,
    warning: <AlertTriangle className="w-5 h-5 text-amber-400" />,
    primary: <HelpCircle className="w-5 h-5 text-primary" />,
  };

  const buttonClasses = {
    danger: "bg-rose-600 hover:bg-rose-500 text-white shadow-rose-600/25",
    warning: "bg-amber-600 hover:bg-amber-500 text-white shadow-amber-600/25",
    primary: "bg-primary hover:bg-primary-hover text-primary-foreground shadow-blue-600/25",
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="sm"
      icon={icons[variant]}
      footer={
        <>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-navy-800 hover:bg-navy-700 disabled:opacity-50 text-slate-300 text-xs font-semibold transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`px-4 py-2 rounded-lg text-xs font-semibold shadow-md disabled:opacity-50 flex items-center gap-2 transition-all cursor-pointer ${buttonClasses[variant]}`}
          >
            {loading && (
              <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            )}
            <span>{loading ? "Processing..." : confirmLabel}</span>
          </button>
        </>
      }
    >
      <div className="space-y-2">
        {description && (
          <p className="text-xs text-slate-300 leading-relaxed">{description}</p>
        )}
      </div>
    </Modal>
  );
};
