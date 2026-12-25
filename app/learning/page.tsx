"use client";

import React, { useState } from "react";
import { GraduationCap, Search, BookOpen, HelpCircle, CheckCircle2, ChevronRight, Copy, Check } from "lucide-react";
import { useToast } from "@/components/ui/Toast";

interface GlossaryTerm {
  term: string;
  abbreviation?: string;
  category: "equipment" | "rates" | "documents" | "regulations" | "operations";
  definition: string;
  dispatcherTip: string;
}

const GLOSSARY: GlossaryTerm[] = [
  {
    term: "Rate Confirmation",
    abbreviation: "Rate Con",
    category: "documents",
    definition: "The legally binding contract between the broker and motor carrier specifying the agreed freight rate, pickup/delivery windows, load details, and accessorial conditions.",
    dispatcherTip: "NEVER send a driver to load until an executed Rate Con is signed and in hand. Email agreements are not sufficient protection.",
  },
  {
    term: "Truck Order Not Used",
    abbreviation: "TONU",
    category: "rates",
    definition: "Compensation fee paid by a broker/shipper when a dispatched truck arrives at a shipper facility and the load is cancelled through no fault of the carrier.",
    dispatcherTip: "Standard US TONU is between $150 and $250. Always verify arrival time and document it with gate security.",
  },
  {
    term: "Bill of Lading",
    abbreviation: "BOL",
    category: "documents",
    definition: "The master shipping document issued by the shipper detailing freight contents, piece count, weight, and delivery destination. Becomes a POD once signed by the consignee.",
    dispatcherTip: "Driver must count pieces and check for damage before signing. Driver notes like 'Shipper Load and Count' (SLC) protect against false shortage claims.",
  },
  {
    term: "Proof of Delivery",
    abbreviation: "POD",
    category: "documents",
    definition: "The signed Bill of Lading acknowledging that the receiver/consignee has received the freight in good order.",
    dispatcherTip: "Get a clear photo of the stamped POD as soon as the driver leaves the dock door to immediately trigger factoring or invoice payment.",
  },
  {
    term: "Detention",
    category: "rates",
    definition: "Hourly fee charged by the carrier when a driver is delayed at a shipper or receiver facility beyond the standard 2 hours of 'free time'.",
    dispatcherTip: "Standard detention is $50 to $75/hour. Inform the broker at least 30 minutes BEFORE the 2 hours of free time expires, and ensure driver gets time-in and time-out stamps.",
  },
  {
    term: "Deadhead Miles",
    abbreviation: "DH",
    category: "operations",
    definition: "Miles driven with an empty trailer from the current staging location to the shipper's pickup point, or from the delivery point to home base.",
    dispatcherTip: "Deadhead burns fuel and driver pay with zero direct revenue. Always factor deadhead into your True Rate Per Mile (RPM).",
  },
  {
    term: "Hours of Service",
    abbreviation: "HOS",
    category: "regulations",
    definition: "Federal Motor Carrier Safety Administration (FMCSA) safety rules governing maximum driving time (11 hours driving within a 14-hour on-duty window following 10 consecutive hours off-duty).",
    dispatcherTip: "Never commit a driver to a team-transit transit time on a solo-driver load. Violating HOS results in out-of-service orders and heavy carrier penalties.",
  },
  {
    term: "Lumper Fee",
    category: "rates",
    definition: "Third-party labor fee charged at grocery or retail distribution warehouses for workers who unload pallets from the trailer.",
    dispatcherTip: "Always confirm broker covers lumper fees upfront. Broker must provide an EFS or Comchek authorization code before driver pays.",
  },
  {
    term: "Electronic Logging Device",
    abbreviation: "ELD",
    category: "regulations",
    definition: "Mandatory hardware connected directly to the truck's engine diagnostics to automatically record driving hours and compliance with HOS rules.",
    dispatcherTip: "Brokers often request temporary ELD tracking access (e.g. via MacroPoint, Trucker Tools) for continuous GPS updates.",
  },
  {
    term: "Motor Carrier Number",
    abbreviation: "MC #",
    category: "regulations",
    definition: "Unique operating authority identifier assigned by the FMCSA authorizing interstate transportation of freight.",
    dispatcherTip: "Brokers check your carrier's MC authority status, safety score, and days-active before sending a carrier setup packet.",
  },
];

export default function LearningPage() {
  const { toast } = useToast();
  const [searchTerm, setSearchTerm] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("ALL");
  const [copiedTerm, setCopiedTerm] = useState<string | null>(null);

  const filteredGlossary = GLOSSARY.filter((item) => {
    const matchesCategory = activeCategory === "ALL" || item.category === activeCategory;
    const matchesSearch =
      item.term.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (item.abbreviation && item.abbreviation.toLowerCase().includes(searchTerm.toLowerCase())) ||
      item.definition.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const handleCopyTip = (item: GlossaryTerm) => {
    navigator.clipboard.writeText(`${item.term}: ${item.dispatcherTip}`);
    setCopiedTerm(item.term);
    toast.info(`Copied dispatcher tip for "${item.term}"`);
    setTimeout(() => setCopiedTerm(null), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">US Trucking Learning Center</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              Module 18
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Essential procedures, load-board jargon, broker negotiation tactics, and FMCSA regulations for dispatchers.
          </p>
        </div>
      </div>

      {/* Search and Category Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search trucking terms (e.g. TONU, Rate Con, Detention, BOL, HOS)..."
            className="w-full h-9 pl-9 pr-4 rounded-lg bg-navy-950 border border-border text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:border-primary"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {["ALL", "rates", "documents", "regulations", "operations"].map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                activeCategory === cat
                  ? "bg-primary text-primary-foreground"
                  : "bg-navy-900 border border-border text-zinc-300 hover:text-white"
              }`}
            >
              {cat === "ALL" ? "All Topics" : cat.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Glossary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredGlossary.map((item) => (
          <div
            key={item.term}
            className="rounded-xl border border-border bg-navy-900/40 p-4 space-y-3 hover:border-primary/40 transition-colors flex flex-col justify-between"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-white text-sm">{item.term}</h3>
                  {item.abbreviation && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-primary/15 text-primary border border-primary/30">
                      {item.abbreviation}
                    </span>
                  )}
                </div>
                <span className="text-[10px] uppercase font-semibold text-zinc-500 px-2 py-0.5 rounded bg-navy-950 border border-navy-800">
                  {item.category}
                </span>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">{item.definition}</p>
            </div>

            <div className="p-2.5 rounded-lg bg-navy-950 border border-emerald-500/20 text-xs space-y-1 mt-2">
              <div className="flex items-center justify-between text-emerald-400 font-semibold text-[11px]">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Dispatcher Action Tip:</span>
                </span>
                <button
                  onClick={() => handleCopyTip(item)}
                  className="text-zinc-400 hover:text-emerald-300 transition-colors p-1"
                  title="Copy tip to clipboard"
                >
                  {copiedTerm === item.term ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              <p className="text-zinc-300 text-[11px] leading-relaxed">{item.dispatcherTip}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
