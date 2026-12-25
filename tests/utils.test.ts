import { describe, it, expect } from "vitest";
import { formatCurrency, formatMiles, formatRPM, PROVENANCE_CONFIG } from "@/lib/utils";

describe("Foundation Utilities & Math Safety", () => {
  it("formats positive USD currency correctly", () => {
    expect(formatCurrency(2450)).toBe("$2,450.00");
    expect(formatCurrency(100.5)).toBe("$100.50");
  });

  it("handles null, undefined, and NaN gracefully without crashing", () => {
    expect(formatCurrency(null)).toBe("$0.00");
    expect(formatCurrency(undefined)).toBe("$0.00");
    expect(formatCurrency(NaN)).toBe("$0.00");
  });

  it("formats mileage properly with thousand separators", () => {
    expect(formatMiles(925)).toBe("925 mi");
    expect(formatMiles(1500.4)).toBe("1,500 mi");
    expect(formatMiles(null)).toBe("0 mi");
    expect(formatMiles(undefined)).toBe("0 mi");
  });

  it("calculates Rate Per Mile (RPM) with zero-division safety", () => {
    // Normal case: $2400 / 800 miles = $3.00/mi
    expect(formatRPM(2400, 800)).toBe("$3.00/mi");

    // Zero-miles edge case must not throw Infinity or NaN
    expect(formatRPM(2400, 0)).toBe("$0.00/mi");
    expect(formatRPM(0, 500)).toBe("$0.00/mi");
    expect(formatRPM(null, 500)).toBe("$0.00/mi");
  });

  it("contains all required strict provenance keys", () => {
    expect(PROVENANCE_CONFIG.VERIFIED_FACT).toBeDefined();
    expect(PROVENANCE_CONFIG.USER_PROVIDED).toBeDefined();
    expect(PROVENANCE_CONFIG.AI_EXTRACTED).toBeDefined();
    expect(PROVENANCE_CONFIG.CALCULATED).toBeDefined();
    expect(PROVENANCE_CONFIG.ESTIMATE).toBeDefined();
    expect(PROVENANCE_CONFIG.ASSUMPTION).toBeDefined();
    expect(PROVENANCE_CONFIG.NEEDS_VERIFICATION).toBeDefined();
  });
});
