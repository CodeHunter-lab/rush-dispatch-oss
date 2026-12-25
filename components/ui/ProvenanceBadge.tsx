import React from "react";
import { ProvenanceSource, PROVENANCE_CONFIG } from "@/lib/utils";
import { Info } from "lucide-react";

interface ProvenanceBadgeProps {
  source: ProvenanceSource;
  size?: "sm" | "md";
  showIcon?: boolean;
}

export const ProvenanceBadge: React.FC<ProvenanceBadgeProps> = ({
  source,
  size = "sm",
  showIcon = true,
}) => {
  const config = PROVENANCE_CONFIG[source] || PROVENANCE_CONFIG.NEEDS_VERIFICATION;

  return (
    <span
      title={`${config.label}: ${config.description}`}
      className={`inline-flex items-center gap-1 font-medium border rounded-full transition-colors cursor-help ${
        config.badgeClass
      } ${size === "sm" ? "text-xs px-2 py-0.5" : "text-sm px-2.5 py-1"}`}
    >
      {showIcon && <Info className="w-3 h-3 opacity-80" />}
      <span>{config.label}</span>
    </span>
  );
};
