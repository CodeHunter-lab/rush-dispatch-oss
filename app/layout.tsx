import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/layout/AppShell";
import { ToastProvider } from "@/components/ui/Toast";
import { ThemeProvider } from "@/components/theme/ThemeProvider";

const inter = Inter({ subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Rush Dispatch — Emerald Command Logistics Console",
  description:
    "Enterprise US trucking dispatch control center for fleet operations, deterministic matching, trip economics, and broker communications.",
};

const THEME_INIT_SCRIPT = `
(function() {
  try {
    var raw = localStorage.getItem("rush_theme_prefs");
    var prefs = raw ? JSON.parse(raw) : { theme: "emerald", accent: "emerald" };
    var t = ["emerald","navy","charcoal","light"].indexOf(prefs.theme) >= 0 ? prefs.theme : "emerald";
    var a = ["emerald","blue","indigo","amber","cyan"].indexOf(prefs.accent) >= 0 ? prefs.accent : "emerald";
    var r = document.documentElement;
    r.setAttribute("data-theme", t);
    r.setAttribute("data-accent", a);
    if (t === "light") r.classList.remove("dark");
    else r.classList.add("dark");
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark" data-theme="emerald" data-accent="emerald" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className={inter.className}>
        <ThemeProvider>
          <ToastProvider>
            <AppShell>{children}</AppShell>
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
