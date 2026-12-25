import React from "react";
import { LucideIcon } from "lucide-react";
import { ProvenanceSource } from "@/lib/utils";
import { ProvenanceBadge } from "./ProvenanceBadge";

interface MetricCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  iconColor?: string;
  provenance?: ProvenanceSource;
  alert?: boolean;
  alertMessage?: string;
}

export const MetricCard: React.FC<MetricCardProps> = ({
  title,
  value,
  subtitle,
  icon: Icon,
  iconColor = "text-primary",
  provenance,
  alert = false,
  alertMessage,
}) => {
  return (
    <div
      className={`relative overflow-hidden rounded-xl border bg-card p-4 transition-all duration-200 hover:border-primary/40 hover:bg-accent/50 shadow-sm ${
        alert ? "border-warning/50 bg-warning/5" : "border-border"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
          {title}
        </span>
        <div className={`p-2 rounded-lg bg-secondary border border-border/80 ${iconColor}`}>
          <Icon className="w-4 h-4" />
        </div>
      </div>

      <div className="mt-3 flex items-baseline justify-between gap-2">
        <div className="text-2xl font-bold tracking-tight text-foreground tabular-nums">{value}</div>
        {provenance && <ProvenanceBadge source={provenance} size="sm" />}
      </div>

      {subtitle && <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>}

      {alert && alertMessage && (
        <div className="mt-2.5 pt-2 border-t border-warning/25 text-xs font-medium text-warning flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-warning animate-pulse" />
          <span>{alertMessage}</span>
        </div>
      )}
    </div>
  );
};
