"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeMode = "emerald" | "navy" | "charcoal" | "light";
export type AccentColor = "emerald" | "blue" | "indigo" | "cyan" | "amber";

export interface ThemePreferences {
  theme: ThemeMode;
  accent: AccentColor;
}

export const THEME_OPTIONS: Array<{
  id: ThemeMode;
  label: string;
  description: string;
  previewBg: string;
  previewCard: string;
  previewText: string;
  previewAccent: string;
}> = [
  {
    id: "emerald",
    label: "Emerald Command",
    description: "Forest-black enterprise logistics control center (Default)",
    previewBg: "#07130F",
    previewCard: "#13281E",
    previewText: "#EDF8F1",
    previewAccent: "#1FB981",
  },
  {
    id: "navy",
    label: "Command Navy",
    description: "Restrained deep navy & slate console",
    previewBg: "#060911",
    previewCard: "#0E1424",
    previewText: "#F8FAFC",
    previewAccent: "#3B82F6",
  },
  {
    id: "charcoal",
    label: "Modern Charcoal",
    description: "Neutral graphite & carbon dark workspace",
    previewBg: "#09090B",
    previewCard: "#18181B",
    previewText: "#FAFAFA",
    previewAccent: "#3B82F6",
  },
  {
    id: "light",
    label: "Daylight Ops",
    description: "High-contrast crisp light logistics theme",
    previewBg: "#F1F5F9",
    previewCard: "#FFFFFF",
    previewText: "#0F172A",
    previewAccent: "#1FB981",
  },
];

export const ACCENT_OPTIONS: Array<{
  id: AccentColor;
  label: string;
  swatch: string;
}> = [
  { id: "emerald", label: "Command Emerald", swatch: "#1FB981" },
  { id: "blue", label: "Logistics Blue", swatch: "#3B82F6" },
  { id: "indigo", label: "Royal Indigo", swatch: "#6366F1" },
  { id: "cyan", label: "Steel Cyan", swatch: "#54C8BE" },
  { id: "amber", label: "Signal Amber", swatch: "#E6B45A" },
];

export const DEFAULT_THEME_PREFS: ThemePreferences = {
  theme: "emerald",
  accent: "emerald",
};

const STORAGE_KEY = "rush_theme_prefs";

interface ThemeContextValue {
  theme: ThemeMode;
  accent: AccentColor;
  setTheme: (theme: ThemeMode) => void;
  setAccent: (accent: AccentColor) => void;
  resetTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: DEFAULT_THEME_PREFS.theme,
  accent: DEFAULT_THEME_PREFS.accent,
  setTheme: () => {},
  setAccent: () => {},
  resetTheme: () => {},
});

function applyThemeToDom(prefs: ThemePreferences) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.setAttribute("data-theme", prefs.theme);
  root.setAttribute("data-accent", prefs.accent);
  if (prefs.theme === "light") {
    root.classList.remove("dark");
  } else {
    root.classList.add("dark");
  }
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [prefs, setPrefs] = useState<ThemePreferences>(DEFAULT_THEME_PREFS);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const validTheme: ThemeMode =
          parsed.theme === "emerald" ||
          parsed.theme === "navy" ||
          parsed.theme === "charcoal" ||
          parsed.theme === "light"
            ? parsed.theme
            : DEFAULT_THEME_PREFS.theme;
        const validAccent: AccentColor =
          parsed.accent === "emerald" ||
          parsed.accent === "blue" ||
          parsed.accent === "indigo" ||
          parsed.accent === "amber" ||
          parsed.accent === "cyan"
            ? parsed.accent
            : DEFAULT_THEME_PREFS.accent;
        const next = { theme: validTheme, accent: validAccent };
        setPrefs(next);
        applyThemeToDom(next);
        return;
      }
    } catch {
      // Fallback to default
    }
    applyThemeToDom(DEFAULT_THEME_PREFS);
  }, []);

  const updatePrefs = (next: ThemePreferences) => {
    setPrefs(next);
    applyThemeToDom(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const setTheme = (theme: ThemeMode) => updatePrefs({ ...prefs, theme });
  const setAccent = (accent: AccentColor) => updatePrefs({ ...prefs, accent });
  const resetTheme = () => updatePrefs(DEFAULT_THEME_PREFS);

  return (
    <ThemeContext.Provider
      value={{
        theme: prefs.theme,
        accent: prefs.accent,
        setTheme,
        setAccent,
        resetTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme() {
  return useContext(ThemeContext);
}
