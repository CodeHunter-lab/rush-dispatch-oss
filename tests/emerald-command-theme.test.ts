import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import {
  DEFAULT_THEME_PREFS,
  THEME_OPTIONS,
  ACCENT_OPTIONS,
} from "@/components/theme/ThemeProvider";

describe("Emerald Command Design System & Theme Regression", () => {
  it("defaults new users to Emerald Command theme and accent", () => {
    expect(DEFAULT_THEME_PREFS.theme).toBe("emerald");
    expect(DEFAULT_THEME_PREFS.accent).toBe("emerald");
  });

  it("preserves all four themes: Emerald Command, Command Navy, Modern Charcoal, Daylight Ops", () => {
    const ids = THEME_OPTIONS.map((t) => t.id);
    expect(ids).toEqual(["emerald", "navy", "charcoal", "light"]);
    const emerald = THEME_OPTIONS.find((t) => t.id === "emerald");
    expect(emerald?.previewBg).toBe("#07130F");
    expect(emerald?.previewCard).toBe("#13281E");
    expect(emerald?.previewAccent).toBe("#1FB981");
  });

  it("preserves all five accent palettes with Command Emerald first", () => {
    const ids = ACCENT_OPTIONS.map((a) => a.id);
    expect(ids).toEqual(["emerald", "blue", "indigo", "cyan", "amber"]);
  });

  it("defines Emerald Command CSS tokens and reduced-motion support in globals.css", () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), "app/globals.css"), "utf8");
    expect(css).toContain('[data-theme="emerald"]');
    expect(css).toContain("--background: 160 46% 5%");
    expect(css).toContain("--primary: 158 71% 42%");
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain("tabular-nums");
  });

  it("includes FOUC-prevention init script and Emerald Command default in layout.tsx", () => {
    const layout = fs.readFileSync(path.resolve(process.cwd(), "app/layout.tsx"), "utf8");
    expect(layout).toContain('data-theme="emerald"');
    expect(layout).toContain('data-accent="emerald"');
    expect(layout).toContain("rush_theme_prefs");
  });
});
