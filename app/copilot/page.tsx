"use client";

import React, { useState, useEffect } from "react";
import {
  BotMessageSquare,
  Sparkles,
  Copy,
  Check,
  Send,
  Shield,
  FileText,
  AlertCircle,
  RotateCcw,
  Loader2,
  CheckCircle2,
  Info,
  Truck,
  Package,
  Users,
  Clock,
  RefreshCw,
  TrendingUp,
  DollarSign,
  AlertTriangle,
  BookmarkCheck,
  Phone,
  Mail,
  ArrowRight,
  Calculator,
  Sliders,
  FileSpreadsheet,
  CheckCircle,
  XCircle,
  Trash2,
} from "lucide-react";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { ProvenanceSource } from "@/lib/utils";
import { useToast } from "@/components/ui/Toast";
import { Modal } from "@/components/ui/Modal";
import type { OperationalSnapshot } from "@/lib/ai/db-tools";
import {
  calculateLoadProfitability,
  LoadProfitabilityResult,
  LoadTruckMatchAnalysis,
} from "@/lib/ai/profitability";
import {
  BROKER_COMM_WORKFLOWS,
  BrokerCommWorkflowMeta,
  calculateCounteroffer,
  generateDeterministicBrokerDraft,
  CounterofferAnalysis,
  ResolvedBrokerContext,
} from "@/lib/ai/broker-comm";
import {
  ExtractedLoadData,
  SUPPORTED_EQUIPMENT_TYPES,
  SupportedEquipmentType,
} from "@/lib/ai/load-extractor";

interface ProviderStatus {
  configured: boolean;
  model: string;
  provider: "gemini" | "mock";
}

interface DbLoad {
  id: string;
  refNumber: string;
  originCity: string;
  originState: string;
  destinationCity: string;
  destinationState: string;
  equipmentRequired: string;
  commodity: string;
  weightLbs: number;
  loadedMiles: number;
  offeredRate: number;
  brokerName: string;
  brokerageCompany: string;
  brokerEmail?: string;
  brokerPhone?: string;
  status: string;
  pickupDate: string;
  pickupTimeWindow?: string;
  deliveryDate: string;
  deliveryTimeWindow?: string;
  assignedTruck?: { unitNumber: string };
  assignedDriver?: { fullName: string; phone: string };
}

interface DbContact {
  id: string;
  name: string;
  company: string;
  role: string;
  email?: string;
  phone?: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "copilot";
  text: string;
  timestamp: string;
  provenance: ProvenanceSource;
}

type CopilotTab = "chat" | "profitability" | "matching" | "studio" | "extract";

export default function CopilotPage() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<CopilotTab>("chat");
  const [copied, setCopied] = useState(false);

  // Provider Status
  const [providerStatus, setProviderStatus] = useState<ProviderStatus | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(true);

  // Database-Aware Operational Snapshot & Match Analysis
  const [operationalSnapshot, setOperationalSnapshot] = useState<OperationalSnapshot | null>(null);
  const [matchAnalysis, setMatchAnalysis] = useState<LoadTruckMatchAnalysis | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [loadingMatch, setLoadingMatch] = useState(false);

  // Database records for selectors
  const [dbLoads, setDbLoads] = useState<DbLoad[]>([]);
  const [dbContacts, setDbContacts] = useState<DbContact[]>([]);
  const [selectedLoadId, setSelectedLoadId] = useState<string>("");
  const [selectedContactId, setSelectedContactId] = useState<string>("");

  // 1. AI Chat & Operational Q&A State
  const [customPrompt, setCustomPrompt] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: "init-welcome",
      role: "copilot",
      text: "Rush Dispatch AI Copilot online. Ask operational questions about your fleet, unassigned loads, driver availability, or rate negotiations.",
      timestamp: new Date().toLocaleTimeString(),
      provenance: "VERIFIED_FACT",
    },
  ]);

  // 2. Trip Profitability Calculator State
  const [calcRate, setCalcRate] = useState<number>(2500);
  const [calcLoadedMiles, setCalcLoadedMiles] = useState<number>(950);
  const [calcDeadheadMiles, setCalcDeadheadMiles] = useState<number>(65);
  const [calcDieselPrice, setCalcDieselPrice] = useState<number>(4.10);
  const [calcFuelMpg, setCalcFuelMpg] = useState<number>(6.5);
  const [calcDriverPay, setCalcDriverPay] = useState<number>(0.65);
  const [calcMaintenance, setCalcMaintenance] = useState<number>(0.20);
  const [calcInsurance, setCalcInsurance] = useState<number>(0.18);
  const [calcTolls, setCalcTolls] = useState<number>(50);
  const [profitabilityResult, setProfitabilityResult] = useState<LoadProfitabilityResult | null>(null);

  // 3. Broker Communication Studio State
  const [selectedWorkflow, setSelectedWorkflow] = useState<BrokerCommWorkflowMeta>(BROKER_COMM_WORKFLOWS[0]);
  const [isDrafting, setIsDrafting] = useState(false);
  const [draftContent, setDraftContent] = useState("");
  const [counterAnalysis, setCounterAnalysis] = useState<CounterofferAnalysis | null>(null);

  // Context Parameters for Studio
  const [brokerName, setBrokerName] = useState("Jason / Logistics Team");
  const [brokerCompany, setBrokerCompany] = useState("C.H. Robinson");
  const [brokerEmail, setBrokerEmail] = useState("freight@chrobinson.com");
  const [brokerPhone, setBrokerPhone] = useState("(312) 555-0199");
  const [refNumber, setRefNumber] = useState("CHR-884920");
  const [origin, setOrigin] = useState("Chicago, IL");
  const [dest, setDest] = useState("Dallas, TX");
  const [equip, setEquip] = useState("53' Dry Van");
  const [weightLbs, setWeightLbs] = useState(42000);
  const [counterRate, setCounterRate] = useState(2650);
  const [targetMarginPercent, setTargetMarginPercent] = useState(18);
  const [pickupDate, setPickupDate] = useState("2026-10-25");
  const [pickupWindow, setPickupWindow] = useState("08:00 - 12:00");
  const [deliveryDate, setDeliveryDate] = useState("2026-10-27");
  const [deliveryWindow, setDeliveryWindow] = useState("08:00 - 14:00");
  const [assignedDriver, setAssignedDriver] = useState("[Driver Name]");
  const [assignedDriverPhone, setAssignedDriverPhone] = useState("[Driver Phone]");
  const [assignedTruck, setAssignedTruck] = useState("[Truck Unit #]");
  const [currentLocation, setCurrentLocation] = useState("Memphis, TN (I-40 W MM 18)");
  const [updatedEta, setUpdatedEta] = useState("Tomorrow 10:00 AM CST");
  const [delayReason, setDelayReason] = useState("Severe thunderstorm & road closure on I-40");
  const [detentionHours, setDetentionHours] = useState(2.5);
  const [hourlyDetentionRate, setHourlyDetentionRate] = useState(50);
  const [invoiceNumber, setInvoiceNumber] = useState("INV-2026-1042");
  const [invoiceAmount, setInvoiceAmount] = useState(2650);

  // Save Communication Record Modal State
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [saveChannel, setSaveChannel] = useState<"EMAIL" | "PHONE" | "DAT_MSG" | "SMS">("EMAIL");
  const [saveOutcome, setSaveOutcome] = useState("DRAFT_APPROVED");
  const [saveContactPerson, setSaveContactPerson] = useState(brokerName);
  const [saveAgreedTerms, setSaveAgreedTerms] = useState(`$${counterRate} all-in`);
  const [saveNextFollowUp, setSaveNextFollowUp] = useState("");
  const [isSavingRecord, setIsSavingRecord] = useState(false);

  // 4. AI Load Text Extraction State (Phase 4.5)
  const [extractRawText, setExtractRawText] = useState("");
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractedLoad, setExtractedLoad] = useState<ExtractedLoadData | null>(null);
  const [extractMissingFields, setExtractMissingFields] = useState<string[]>([]);
  const [extractConfidence, setExtractConfidence] = useState<string>("HIGH");
  const [extractProvider, setExtractProvider] = useState<string>("GEMINI");
  const [isSavingExtractedLoad, setIsSavingExtractedLoad] = useState(false);

  // Extracted Load Editable Form
  const [formRefNumber, setFormRefNumber] = useState("");
  const [formBrokerage, setFormBrokerage] = useState("");
  const [formBrokerName, setFormBrokerName] = useState("");
  const [formBrokerPhone, setFormBrokerPhone] = useState("");
  const [formBrokerEmail, setFormBrokerEmail] = useState("");
  const [formOriginCity, setFormOriginCity] = useState("");
  const [formOriginState, setFormOriginState] = useState("");
  const [formDestCity, setFormDestCity] = useState("");
  const [formDestState, setFormDestState] = useState("");
  const [formPickupDate, setFormPickupDate] = useState("");
  const [formPickupWindow, setFormPickupWindow] = useState("");
  const [formDeliveryDate, setFormDeliveryDate] = useState("");
  const [formDeliveryWindow, setFormDeliveryWindow] = useState("");
  const [formEquipment, setFormEquipment] = useState<SupportedEquipmentType>("DRY_VAN");
  const [formWeight, setFormWeight] = useState<number>(40000);
  const [formRate, setFormRate] = useState<number>(2000);
  const [formMiles, setFormMiles] = useState<number>(850);
  const [formCommodity, setFormCommodity] = useState("General Freight");
  const [formInstructions, setFormInstructions] = useState("");
  const [formTemperature, setFormTemperature] = useState("");

  // Recompute profitability whenever calculator inputs change
  useEffect(() => {
    const res = calculateLoadProfitability({
      rate: calcRate,
      loadedMiles: calcLoadedMiles,
      deadheadMiles: calcDeadheadMiles,
      fuelMpg: calcFuelMpg,
      dieselPrice: calcDieselPrice,
      driverPayPerMile: calcDriverPay,
      maintenancePerMile: calcMaintenance,
      insurancePerMile: calcInsurance,
      tollsMisc: calcTolls,
    });
    setProfitabilityResult(res);
  }, [
    calcRate,
    calcLoadedMiles,
    calcDeadheadMiles,
    calcFuelMpg,
    calcDieselPrice,
    calcDriverPay,
    calcMaintenance,
    calcInsurance,
    calcTolls,
  ]);

  // Initial load data
  useEffect(() => {
    async function initData() {
      try {
        const [statusRes, snapshotRes, loadsRes, contactsRes] = await Promise.all([
          fetch("/api/copilot/status"),
          fetch("/api/copilot"),
          fetch("/api/loads"),
          fetch("/api/contacts"),
        ]);

        if (statusRes.ok) {
          const statusData = await statusRes.json();
          setProviderStatus(statusData);
        } else {
          setProviderStatus({ configured: false, model: "gemini-flash-lite-latest", provider: "mock" });
        }

        if (snapshotRes.ok) {
          const snapshotData = await snapshotRes.json();
          if (snapshotData.snapshot) {
            setOperationalSnapshot(snapshotData.snapshot);
          }
        }

        if (loadsRes.ok) {
          const loadsData = await loadsRes.json();
          const lArray = Array.isArray(loadsData) ? loadsData : loadsData.loads || [];
          setDbLoads(lArray);
          if (lArray.length > 0) {
            handleLoadSelect(lArray[0].id, lArray);
          }
        }

        if (contactsRes.ok) {
          const contactsData = await contactsRes.json();
          setDbContacts(Array.isArray(contactsData) ? contactsData : contactsData.contacts || []);
        }
      } catch {
        setProviderStatus({ configured: false, model: "gemini-flash-lite-latest", provider: "mock" });
      } finally {
        setCheckingStatus(false);
      }
    }
    initData();
  }, []);

  const handleRefreshSnapshot = async () => {
    setLoadingSnapshot(true);
    try {
      const res = await fetch("/api/copilot");
      if (res.ok) {
        const data = await res.json();
        if (data.snapshot) {
          setOperationalSnapshot(data.snapshot);
          toast.success("Snapshot Refreshed", "Authorized SQLite operational database metrics updated.");
        }
      }
    } catch {
      toast.error("Error", "Could not refresh database metrics.");
    } finally {
      setLoadingSnapshot(false);
    }
  };

  const handleLoadSelect = async (loadId: string, currentLoads?: DbLoad[]) => {
    setSelectedLoadId(loadId);
    if (!loadId) return;

    const sourceLoads = currentLoads || dbLoads;
    const load = sourceLoads.find((l) => l.id === loadId);
    if (!load) return;

    setRefNumber(load.refNumber);
    setOrigin(`${load.originCity}, ${load.originState}`);
    setDest(`${load.destinationCity}, ${load.destinationState}`);
    setEquip(load.equipmentRequired.replace("_", " "));
    setWeightLbs(load.weightLbs);
    setCalcRate(load.offeredRate);
    setCalcLoadedMiles(load.loadedMiles);
    setPickupDate(load.pickupDate);
    setDeliveryDate(load.deliveryDate);

    if (load.brokerName) setBrokerName(load.brokerName);
    if (load.brokerageCompany) setBrokerCompany(load.brokerageCompany);
    if (load.brokerEmail) setBrokerEmail(load.brokerEmail);
    if (load.brokerPhone) setBrokerPhone(load.brokerPhone);

    if (load.assignedDriver) {
      setAssignedDriver(load.assignedDriver.fullName);
      setAssignedDriverPhone(load.assignedDriver.phone);
    } else {
      setAssignedDriver("[Driver Name]");
      setAssignedDriverPhone("[Driver Phone]");
    }

    if (load.assignedTruck) {
      setAssignedTruck(`Unit #${load.assignedTruck.unitNumber}`);
    } else {
      setAssignedTruck("[Truck Unit #]");
    }

    // Recompute counteroffer
    const analysis = calculateCounteroffer({
      offeredRate: load.offeredRate,
      loadedMiles: load.loadedMiles,
      deadheadMiles: calcDeadheadMiles,
      targetMarginPercent,
    });
    setCounterAnalysis(analysis);
    setCounterRate(analysis.suggestedCounteroffer);
    setSaveAgreedTerms(`$${analysis.suggestedCounteroffer} all-in`);

    // Fetch truck matching analysis for this load
    setLoadingMatch(true);
    try {
      const matchRes = await fetch(`/api/copilot?loadRef=${load.refNumber}`);
      if (matchRes.ok) {
        const matchData = await matchRes.json();
        if (matchData.matchAnalysis) {
          setMatchAnalysis(matchData.matchAnalysis);
        }
      }
    } catch {
      // ignore
    } finally {
      setLoadingMatch(false);
    }
  };

  const handleContactSelect = (contactId: string) => {
    setSelectedContactId(contactId);
    if (!contactId) return;

    const contact = dbContacts.find((c) => c.id === contactId);
    if (!contact) return;

    setBrokerName(contact.name);
    setBrokerCompany(contact.company);
    if (contact.email) setBrokerEmail(contact.email);
    if (contact.phone) setBrokerPhone(contact.phone);
    setSaveContactPerson(contact.name);

    toast.info("Broker Linked", `Linked context to ${contact.name} (${contact.company}).`);
  };

  // AI Chat Submission
  const handleCustomAiGenerate = async (presetPrompt?: string) => {
    const promptToRun = presetPrompt || customPrompt;
    if (!promptToRun.trim()) {
      toast.error("Prompt Required", "Please enter a dispatch question or scenario.");
      return;
    }

    if (presetPrompt) {
      setCustomPrompt(presetPrompt);
    }

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      text: promptToRun,
      timestamp: new Date().toLocaleTimeString(),
      provenance: "VERIFIED_FACT",
    };
    setChatMessages((prev) => [...prev, userMsg]);
    setIsGenerating(true);

    try {
      const res = await fetch("/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: promptToRun,
          context: {
            brokerName,
            loadReference: refNumber,
            origin,
            destination: dest,
            targetRate: counterRate,
          },
          category: "OPERATIONAL_QUERY",
          includeOperationalContext: true,
        }),
      });

      const data = await res.json();
      const replyText = data.text || data.message || "No response received.";
      const prov: "AI_ASSISTED" | "VERIFIED_FACT" | "CALCULATED" =
        data.provider === "GEMINI" ? "AI_ASSISTED" : "VERIFIED_FACT";

      const aiMsg: ChatMessage = {
        id: `copilot-${Date.now()}`,
        role: "copilot",
        text: replyText,
        timestamp: new Date().toLocaleTimeString(),
        provenance: prov,
      };

      setChatMessages((prev) => [...prev, aiMsg]);
      if (data.operationalSnapshot) setOperationalSnapshot(data.operationalSnapshot);
      if (data.matchAnalysis) setMatchAnalysis(data.matchAnalysis);
    } catch {
      toast.error("Error", "Failed to connect to Copilot API.");
    } finally {
      setIsGenerating(false);
      setCustomPrompt("");
    }
  };

  // Broker Draft Generator
  const handleGenerateBrokerDraft = async (wf: BrokerCommWorkflowMeta) => {
    setIsDrafting(true);
    setSelectedWorkflow(wf);

    const contextPayload = {
      workflowId: wf.id,
      loadId: selectedLoadId || undefined,
      loadRef: refNumber,
      contactId: selectedContactId || undefined,
      deadheadMiles: calcDeadheadMiles,
      currentLocation,
      updatedEta,
      delayReason,
      detentionHours,
      hourlyDetentionRate,
      invoiceNumber,
      invoiceAmount,
      targetMarginPercent,
      counterRate,
    };

    try {
      const res = await fetch("/api/copilot/broker-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(contextPayload),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setDraftContent(data.text);
        if (data.counterAnalysis) setCounterAnalysis(data.counterAnalysis);
        toast.success("Draft Generated", `${wf.title} ready for dispatcher review.`);
      } else {
        // Fallback local deterministic
        const fallbackCtx: ResolvedBrokerContext = {
          brokerName,
          brokerCompany,
          brokerEmail,
          brokerPhone,
          isBrokerKnown: Boolean(selectedContactId),
          refNumber,
          origin,
          destination: dest,
          pickupDate,
          pickupTimeWindow: pickupWindow,
          deliveryDate,
          deliveryTimeWindow: deliveryWindow,
          equipmentRequired: equip,
          commodity: "General Freight",
          weightLbs,
          loadedMiles: calcLoadedMiles,
          offeredRate: calcRate,
          status: "UNDER_REVIEW",
          isLoadKnown: Boolean(selectedLoadId),
          assignedTruckUnit: assignedTruck,
          assignedDriverName: assignedDriver,
          assignedDriverPhone,
          isDriverAssigned: assignedDriver !== "[Driver Name]",
          isTruckAssigned: assignedTruck !== "[Truck Unit #]",
          deadheadMiles: calcDeadheadMiles,
          currentLocation,
          updatedEta,
          delayReason,
          detentionHours,
          hourlyDetentionRate,
          invoiceNumber,
          invoiceAmount,
          targetMarginPercent,
          counterRate,
        };
        const text = generateDeterministicBrokerDraft(wf.id, fallbackCtx, counterAnalysis || undefined);
        setDraftContent(text);
        toast.info("Deterministic Draft", "Generated using verified database ground truth.");
      }
    } catch {
      toast.error("Error", "Could not generate broker draft.");
    } finally {
      setIsDrafting(false);
    }
  };

  // Copy helper
  const handleCopyText = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success("Copied to Clipboard", "Text ready to paste.");
    setTimeout(() => setCopied(false), 2000);
  };

  // Save approved communication record to SQLite
  const handleSaveCommunicationRecord = async () => {
    if (!draftContent.trim()) {
      toast.error("Empty Draft", "Cannot save an empty communication message.");
      return;
    }

    setIsSavingRecord(true);
    try {
      const res = await fetch("/api/communications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactId: selectedContactId || undefined,
          loadId: selectedLoadId || undefined,
          channel: saveChannel,
          contactPerson: saveContactPerson || brokerName || "Broker Representative",
          summary: draftContent,
          outcome: saveOutcome,
          agreedTerms: saveAgreedTerms,
          nextFollowUpDate: saveNextFollowUp || undefined,
        }),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || "Failed to save record.");
      }

      setIsSaveModalOpen(false);
      toast.success("Record Saved", "Logged into authorized database communication history.");
    } catch (err: any) {
      toast.error("Save Error", err.message || "Failed to record communication.");
    } finally {
      setIsSavingRecord(false);
    }
  };

  // 4. AI Load Text Extraction Handler
  const handleExtractLoad = async () => {
    if (!extractRawText.trim() || extractRawText.trim().length < 10) {
      toast.error("Input Required", "Please paste load posting text or rate confirmation details (min 10 characters).");
      return;
    }

    setIsExtracting(true);
    try {
      const res = await fetch("/api/copilot/extract-load", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawText: extractRawText }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to extract load attributes.");
      }

      const ext: ExtractedLoadData = data.extracted;
      setExtractedLoad(ext);
      setExtractMissingFields(data.missingFields || []);
      setExtractConfidence(data.confidence || "MEDIUM");
      setExtractProvider(data.provider || "GEMINI");

      // Populate editable fields
      setFormRefNumber(ext.refNumber || `LD-${Date.now().toString().slice(-6)}`);
      setFormBrokerage(ext.brokerageCompany || "Brokerage / Logistics");
      setFormBrokerName(ext.brokerName || "Broker Rep");
      setFormBrokerPhone(ext.brokerPhone || "");
      setFormBrokerEmail(ext.brokerEmail || "");
      setFormOriginCity(ext.originCity || "");
      setFormOriginState(ext.originState || "");
      setFormDestCity(ext.destinationCity || "");
      setFormDestState(ext.destinationState || "");
      setFormPickupDate(ext.pickupDate || new Date().toISOString().split("T")[0]);
      setFormPickupWindow(ext.pickupTimeWindow || "08:00 - 16:00");
      setFormDeliveryDate(ext.deliveryDate || new Date(Date.now() + 86400000 * 2).toISOString().split("T")[0]);
      setFormDeliveryWindow(ext.deliveryTimeWindow || "08:00 - 16:00");
      setFormEquipment(ext.equipmentRequired || "DRY_VAN");
      setFormWeight(ext.weightLbs || 40000);
      setFormRate(ext.offeredRate || 2200);
      setFormMiles(ext.loadedMiles || 750);
      setFormCommodity(ext.commodity || "General Freight");
      setFormInstructions(ext.specialInstructions || "");
      setFormTemperature(ext.temperature || "");

      toast.success("Load Extracted", `Parsed attributes using ${data.provider === "GEMINI" ? "Google Gemini" : "Deterministic Engine"}. Review before saving.`);
    } catch (err: any) {
      toast.error("Extraction Failed", err.message || "Could not parse load text.");
    } finally {
      setIsExtracting(false);
    }
  };

  // Save Extracted Load explicitly to SQLite via POST /api/loads
  const handleSaveExtractedLoad = async () => {
    if (!formRefNumber.trim() || !formOriginCity.trim() || !formDestCity.trim()) {
      toast.error("Validation Error", "Reference #, Origin City, and Destination City are required.");
      return;
    }

    setIsSavingExtractedLoad(true);
    try {
      const payload = {
        refNumber: formRefNumber.trim(),
        brokerageCompany: formBrokerage.trim() || "Brokerage Listing",
        brokerName: formBrokerName.trim() || "Broker Rep",
        brokerPhone: formBrokerPhone.trim() || undefined,
        brokerEmail: formBrokerEmail.trim() || undefined,
        originCity: formOriginCity.trim(),
        originState: formOriginState.trim().toUpperCase() || "IL",
        destinationCity: formDestCity.trim(),
        destinationState: formDestState.trim().toUpperCase() || "TX",
        pickupDate: formPickupDate || new Date().toISOString().split("T")[0],
        pickupTimeWindow: formPickupWindow || undefined,
        deliveryDate: formDeliveryDate || new Date(Date.now() + 86400000).toISOString().split("T")[0],
        deliveryTimeWindow: formDeliveryWindow || undefined,
        equipmentRequired: formEquipment,
        commodity: formCommodity || "General Freight",
        weightLbs: formWeight > 0 ? formWeight : 40000,
        loadedMiles: formMiles > 0 ? formMiles : 0,
        offeredRate: formRate > 0 ? formRate : 0,
        rateProvenance: extractProvider === "GEMINI" ? "AI_EXTRACTED" : "USER_PROVIDED",
        rawListingText: extractRawText.slice(0, 500) || "Extracted via Rush Dispatch AI",
        specialInstructions: formInstructions || undefined,
        status: "UNDER_REVIEW",
      };

      const res = await fetch("/api/loads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to save load.");
      }

      const created = await res.json();
      toast.success("Load Saved in SQLite", `Load ${created.refNumber} created under active loads.`);

      // Refresh loads list
      const loadsRes = await fetch("/api/loads");
      if (loadsRes.ok) {
        const loadsData = await loadsRes.json();
        setDbLoads(Array.isArray(loadsData) ? loadsData : loadsData.loads || []);
      }
      handleRefreshSnapshot();
    } catch (err: any) {
      toast.error("Save Error", err.message || "Failed to create load in database.");
    } finally {
      setIsSavingExtractedLoad(false);
    }
  };

  const loadSampleRateCon = () => {
    setExtractRawText(`RATE CONFIRMATION / LOAD TENDER
Load Reference #: CHR-992810
Brokerage: C.H. Robinson Worldwide (MC# 123456)
Broker Rep: Michael Vance | Phone: (312) 555-8910 | Email: mvance@chrobinson.com
Shipper / Origin: Joliet Logistics Center, Joliet, IL 60435
Pickup Date: 2026-11-04 Appointment: 08:00 - 12:00 CST
Receiver / Destination: Dallas Distribution Center, Dallas, TX 75201
Delivery Date: 2026-11-06 Appointment: 08:00 - 15:00 CST
Equipment: 53' Dry Van Air Ride (Clean, Odor-Free)
Commodity: Packaged Consumer Goods
Weight: 42,500 lbs
Loaded Distance: 925 miles
All-In Agreed Carrier Rate: $2,750.00 USD
Special Instructions: Driver must check in with Load Ref #. 2 hours free time for loading/unloading, detention $50/hr thereafter with signed in/out BOL notation.`);
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Model Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">
              AI Dispatch Copilot & Operations Suite
            </h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
              Phase 4 Enterprise Complete
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Human-controlled AI copilot for operational queries, deterministic trip economics, intelligent equipment matching, broker communication workflows, and load text extraction.
          </p>
        </div>

        {/* Gemini Provider Status Indicator */}
        <div className="flex items-center gap-2">
          {checkingStatus ? (
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-navy-800 text-zinc-400 text-xs border border-zinc-700">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Verifying AI Service...</span>
            </div>
          ) : providerStatus?.configured ? (
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/80 text-emerald-300 text-xs border border-emerald-500/40">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span className="font-semibold">{providerStatus.model}</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-800/60 text-emerald-200">
                Active
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-950/80 text-amber-300 text-xs border border-amber-500/40">
              <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
              <span className="font-semibold">Deterministic Ground Truth</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-800/60 text-amber-200">
                Offline Mode
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 5-Module Navigation Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
        {[
          { id: "chat" as CopilotTab, label: "AI Chat & Operations", icon: BotMessageSquare },
          { id: "profitability" as CopilotTab, label: "Trip Profitability", icon: TrendingUp },
          { id: "matching" as CopilotTab, label: "Truck Matching", icon: Truck },
          { id: "studio" as CopilotTab, label: "Broker Studio", icon: FileText, badge: "10 Workflows" },
          { id: "extract" as CopilotTab, label: "AI Load Extraction", icon: Sparkles, badge: "Rate Con" },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                isActive
                  ? "bg-primary text-primary-foreground shadow-md shadow-blue-600/20"
                  : "bg-navy-900/60 text-zinc-400 hover:text-white hover:bg-navy-800/60 border border-border"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {tab.badge && (
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-navy-950 text-highlight border border-primary/30">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Live Operational Database Snapshot Bar */}
      <div className="p-3.5 rounded-xl bg-navy-900/40 border border-border/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ProvenanceBadge source="VERIFIED_FACT" size="sm" />
          <span className="text-xs font-semibold text-zinc-200">Authorized Fleet Snapshot</span>
          <span className="text-[11px] text-muted-foreground">
            {operationalSnapshot?.timestamp
              ? `Refreshed ${new Date(operationalSnapshot.timestamp).toLocaleTimeString()}`
              : "Connecting to database..."}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-1.5 text-zinc-300">
            <Truck className="w-3.5 h-3.5 text-primary" />
            <span>Available Power Units:</span>
            <span className="font-bold text-white">{operationalSnapshot?.trucks?.availableTrucksCount ?? "—"}</span>
          </div>

          <div className="flex items-center gap-1.5 text-zinc-300">
            <Package className="w-3.5 h-3.5 text-amber-400" />
            <span>Unassigned Loads:</span>
            <span className="font-bold text-white">{operationalSnapshot?.loads?.unassignedCount ?? "—"}</span>
          </div>

          <div className="flex items-center gap-1.5 text-zinc-300">
            <Users className="w-3.5 h-3.5 text-emerald-400" />
            <span>Available Drivers:</span>
            <span className="font-bold text-white">{operationalSnapshot?.drivers?.availableDriversCount ?? "—"}</span>
          </div>

          <div className="flex items-center gap-1.5 text-zinc-300">
            <Clock className="w-3.5 h-3.5 text-rose-400" />
            <span>Overdue Tasks:</span>
            <span className="font-bold text-white">{operationalSnapshot?.tasks?.overdueTasksCount ?? "—"}</span>
          </div>

          <button
            onClick={handleRefreshSnapshot}
            disabled={loadingSnapshot}
            className="p-1.5 rounded hover:bg-navy-800 text-zinc-400 hover:text-white transition-colors cursor-pointer"
            title="Refresh database metrics"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingSnapshot ? "animate-spin text-primary" : ""}`} />
          </button>
        </div>
      </div>

      {/* MODULE 1: AI CHAT & OPERATIONAL Q&A */}
      {activeTab === "chat" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-navy-900/60 p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2">
                <BotMessageSquare className="w-4 h-4 text-primary" />
                <h2 className="text-sm font-bold text-white">Interactive Operational Dialogue</h2>
              </div>
              <span className="text-[11px] text-muted-foreground">
                Grounded in multi-tenant SQLite database records & trip economics
              </span>
            </div>

            {/* Conversation Log */}
            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-2">
              {chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`p-3.5 rounded-xl border text-xs leading-relaxed ${
                    msg.role === "user"
                      ? "bg-primary/15 border-primary/30 text-primary-foreground ml-8"
                      : "bg-navy-950 border-border text-zinc-200 mr-8"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1 pb-1 border-b border-border/40 text-[10px]">
                    <span className="font-semibold text-zinc-400">
                      {msg.role === "user" ? "Dispatcher Request" : "Rush Dispatch Copilot"}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-zinc-500">{msg.timestamp}</span>
                      <ProvenanceBadge source={msg.provenance} size="sm" />
                    </div>
                  </div>
                  <div className="whitespace-pre-wrap font-mono text-[11px] mt-1">{msg.text}</div>
                </div>
              ))}
            </div>

            {/* Quick Operational Chips */}
            <div className="space-y-2 pt-2 border-t border-border/60">
              <span className="text-[11px] font-semibold text-zinc-400 block">Quick Operational Queries:</span>
              <div className="flex flex-wrap gap-2">
                {[
                  "How many trucks are currently available?",
                  "Which loads are still unassigned?",
                  "Is load CHR-884920 profitable?",
                  "What is the estimated profit on load CHR-884920?",
                  "Recommend the best truck for load CHR-884920",
                  "What tasks are overdue?",
                ].map((chip) => (
                  <button
                    key={chip}
                    onClick={() => handleCustomAiGenerate(chip)}
                    disabled={isGenerating}
                    className="text-[11px] px-2.5 py-1 rounded-md bg-navy-950 hover:bg-navy-800 text-zinc-300 hover:text-white border border-navy-700 transition-colors cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            {/* Chat Input */}
            <div className="relative pt-2">
              <textarea
                rows={3}
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder="Ask about available fleet, unassigned loads, load profitability, counteroffers, or operational follow-ups..."
                className="w-full p-3.5 pr-12 rounded-lg bg-navy-950 border border-border text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-primary"
              />
              <button
                onClick={() => handleCustomAiGenerate()}
                disabled={isGenerating || !customPrompt.trim()}
                className="absolute right-3 bottom-5 p-2 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground transition-all cursor-pointer shadow-md"
                title="Send query"
              >
                {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODULE 2: LOAD PROFITABILITY ANALYSIS */}
      {activeTab === "profitability" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Controls (5 cols) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-4 rounded-xl bg-navy-900/60 border border-border space-y-3">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <div className="flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-emerald-400" />
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                    Trip Economics Calculator
                  </h3>
                </div>
                <ProvenanceBadge source="CALCULATED" size="sm" />
              </div>

              <div>
                <label className="text-[11px] text-zinc-400 block mb-1 font-medium">Link Saved Database Load</label>
                <select
                  value={selectedLoadId}
                  onChange={(e) => handleLoadSelect(e.target.value)}
                  className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary cursor-pointer"
                >
                  <option value="">Manual / Custom Load</option>
                  {dbLoads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.refNumber} — {l.originCity}, {l.originState} → {l.destinationCity}, {l.destinationState} (${l.offeredRate.toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <label className="text-[10px] text-zinc-400 block mb-0.5">Offered Rate ($)</label>
                  <input
                    type="number"
                    value={calcRate}
                    onChange={(e) => setCalcRate(parseFloat(e.target.value) || 0)}
                    className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-zinc-400 block mb-0.5">Loaded Miles</label>
                  <input
                    type="number"
                    value={calcLoadedMiles}
                    onChange={(e) => setCalcLoadedMiles(parseFloat(e.target.value) || 0)}
                    className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-zinc-400 block mb-0.5">Deadhead Miles</label>
                  <input
                    type="number"
                    value={calcDeadheadMiles}
                    onChange={(e) => setCalcDeadheadMiles(parseFloat(e.target.value) || 0)}
                    className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-zinc-400 block mb-0.5">Diesel Price ($/gal)</label>
                  <input
                    type="number"
                    step="0.05"
                    value={calcDieselPrice}
                    onChange={(e) => setCalcDieselPrice(parseFloat(e.target.value) || 0)}
                    className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-zinc-400 block mb-0.5">Fuel MPG</label>
                  <input
                    type="number"
                    step="0.1"
                    value={calcFuelMpg}
                    onChange={(e) => setCalcFuelMpg(parseFloat(e.target.value) || 0)}
                    className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-zinc-400 block mb-0.5">Driver Pay ($/mi)</label>
                  <input
                    type="number"
                    step="0.05"
                    value={calcDriverPay}
                    onChange={(e) => setCalcDriverPay(parseFloat(e.target.value) || 0)}
                    className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Results (7 cols) */}
          <div className="lg:col-span-7 space-y-4">
            {profitabilityResult && (
              <div className="p-5 rounded-xl bg-navy-900/60 border border-border space-y-4">
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <h3 className="text-sm font-bold text-white">Trip Economics Breakdown</h3>
                  <span
                    className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                      profitabilityResult.isProfitable
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                        : "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                    }`}
                  >
                    {profitabilityResult.isProfitable ? "PROFITABLE TRIP" : "NEGATIVE MARGIN"}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-navy-950 border border-border">
                    <span className="text-[10px] text-zinc-400 block">Gross Revenue</span>
                    <span className="font-bold text-white text-base">${profitabilityResult.revenue.toLocaleString()}</span>
                  </div>
                  <div className="p-3 rounded-lg bg-navy-950 border border-border">
                    <span className="text-[10px] text-zinc-400 block">Total RPM</span>
                    <span className="font-bold text-primary text-base">${profitabilityResult.ratePerTotalMile.toFixed(2)}/mi</span>
                  </div>
                  <div className="p-3 rounded-lg bg-navy-950 border border-border">
                    <span className="text-[10px] text-zinc-400 block">Operating Cost</span>
                    <span className="font-bold text-zinc-300 text-base">${profitabilityResult.totalEstimatedCost.toLocaleString()}</span>
                  </div>
                  <div className="p-3 rounded-lg bg-navy-950 border border-border">
                    <span className="text-[10px] text-zinc-400 block">Net Margin</span>
                    <span className={`font-bold text-base ${profitabilityResult.isProfitable ? "text-emerald-400" : "text-rose-400"}`}>
                      ${profitabilityResult.estimatedGrossMargin.toLocaleString()} ({profitabilityResult.marginPercentage.toFixed(1)}%)
                    </span>
                  </div>
                </div>

                {/* Operating Cost Breakdown */}
                <div className="p-3 rounded-lg bg-navy-950 border border-border text-xs space-y-2">
                  <span className="font-semibold text-zinc-300 block text-[11px] uppercase tracking-wider">
                    Cost Itemization ({profitabilityResult.totalMiles} total miles):
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-zinc-400">
                    <div>Fuel: <span className="text-white font-medium">${profitabilityResult.estimatedFuelCost}</span></div>
                    <div>Driver: <span className="text-white font-medium">${profitabilityResult.driverCost}</span></div>
                    <div>Maintenance: <span className="text-white font-medium">${profitabilityResult.maintenanceCost}</span></div>
                    <div>Insurance: <span className="text-white font-medium">${profitabilityResult.insuranceCost}</span></div>
                  </div>
                </div>

                <div className="space-y-1.5 text-[11px] text-zinc-400">
                  <span className="font-semibold text-zinc-300 block">Mathematical Assumptions:</span>
                  {profitabilityResult.assumptions.map((a, i) => (
                    <p key={i} className="leading-relaxed italic">ℹ️ {a}</p>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODULE 3: TRUCK MATCHING RECOMMENDATIONS */}
      {activeTab === "matching" && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-navy-900/60 border border-border space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-bold text-white">Intelligent Power Unit Matching Engine</h3>
              </div>
              <ProvenanceBadge source="CALCULATED" size="sm" />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="w-72">
                <label className="text-[11px] text-zinc-400 block mb-1">Evaluate Load from Database</label>
                <select
                  value={selectedLoadId}
                  onChange={(e) => handleLoadSelect(e.target.value)}
                  className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary cursor-pointer"
                >
                  <option value="">Select a load...</option>
                  {dbLoads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.refNumber} ({l.equipmentRequired.replace("_", " ")}, {l.weightLbs.toLocaleString()} lbs)
                    </option>
                  ))}
                </select>
              </div>

              {matchAnalysis && (
                <div className="flex items-center gap-2 pt-5">
                  <button
                    onClick={() => {
                      setActiveTab("studio");
                      handleGenerateBrokerDraft(selectedWorkflow);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Open in Broker Studio</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {loadingMatch && (
              <div className="p-6 text-center text-xs text-zinc-400 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                <span>Evaluating fleet truck compatibility and margins...</span>
              </div>
            )}

            {matchAnalysis && (
              <div className="space-y-3 pt-2">
                <div className="flex items-center gap-3 text-xs text-zinc-300">
                  <span>Compatible Units: <strong className="text-emerald-400">{matchAnalysis.compatibleTrucksCount}</strong></span>
                  <span>Blocked Units: <strong className="text-rose-400">{matchAnalysis.blockedTrucksCount}</strong></span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {matchAnalysis.rankedTrucks.map((truck) => (
                    <div
                      key={truck.truckId}
                      className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                        truck.compatibilityStatus === "COMPATIBLE"
                          ? "bg-navy-950 border-emerald-500/30"
                          : "bg-navy-950/80 border-rose-500/30"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white text-sm">Unit #{truck.unitNumber}</span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                            truck.compatibilityStatus === "COMPATIBLE"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-rose-500/20 text-rose-300"
                          }`}
                        >
                          {truck.compatibilityStatus}
                        </span>
                      </div>

                      <div className="text-[11px] text-zinc-400 space-y-0.5">
                        <p>Equipment: <span className="text-zinc-200">{truck.equipmentType}</span> | Location: <span className="text-zinc-200">{truck.location}</span></p>
                        <p>Payload Capacity: <span className="text-zinc-200">{truck.payloadCapacityLbs.toLocaleString()} lbs</span></p>
                        {truck.estimatedMargin !== undefined && (
                          <p>
                            Estimated Margin: <strong className="text-emerald-400">${truck.estimatedMargin.toLocaleString()}</strong> ({truck.marginPercentage?.toFixed(1)}%)
                          </p>
                        )}
                      </div>

                      {truck.blockers.length > 0 && (
                        <div className="p-2 rounded bg-rose-950/40 border border-rose-500/20 text-rose-300 text-[10px]">
                          <strong>Rejection Reasons:</strong> {truck.blockers.join("; ")}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODULE 4: BROKER COMMUNICATION STUDIO */}
      {activeTab === "studio" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-4">
            <div className="p-4 rounded-xl bg-navy-900/60 border border-border space-y-3">
              <div className="flex items-center gap-2 border-b border-border pb-2">
                <FileText className="w-4 h-4 text-primary" />
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">Database Context Binding</h3>
              </div>

              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Select Load</label>
                <select
                  value={selectedLoadId}
                  onChange={(e) => handleLoadSelect(e.target.value)}
                  className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary cursor-pointer"
                >
                  <option value="">Manual / Custom Parameters</option>
                  {dbLoads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.refNumber} — {l.originCity}, {l.originState} → {l.destinationCity}, {l.destinationState}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Select Broker Contact</label>
                <select
                  value={selectedContactId}
                  onChange={(e) => handleContactSelect(e.target.value)}
                  className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary cursor-pointer"
                >
                  <option value="">Manual / Custom Broker</option>
                  {dbContacts.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} — {c.company}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* 10 Workflows */}
            <div className="p-4 rounded-xl bg-navy-900/60 border border-border space-y-2">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider border-b border-border pb-2">
                Select Workflow
              </h3>
              <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1">
                {BROKER_COMM_WORKFLOWS.map((wf) => {
                  const isSel = selectedWorkflow.id === wf.id;
                  return (
                    <button
                      key={wf.id}
                      onClick={() => handleGenerateBrokerDraft(wf)}
                      className={`w-full p-2 rounded-lg border text-left transition-all text-xs cursor-pointer ${
                        isSel ? "border-blue-500 bg-primary/15 text-primary-foreground" : "border-border/60 bg-navy-950/60 text-zinc-300 hover:bg-navy-900"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-white truncate">{wf.title}</span>
                        <span className="text-[9px] px-1 py-0.2 rounded bg-navy-800 text-highlight border border-navy-700">
                          {wf.category}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 space-y-4">
            {/* Intelligent Rate Negotiation Card */}
            {counterAnalysis && (
              <div className="p-4 rounded-xl bg-navy-900/80 border border-primary/30 space-y-3">
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <div className="flex items-center gap-2">
                    <DollarSign className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider">Rate Negotiation Engine</h3>
                  </div>
                  <ProvenanceBadge source="CALCULATED" size="sm" />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2 rounded bg-navy-950 border border-border">
                    <span className="text-[10px] text-zinc-400 block">Offered Rate</span>
                    <span className="font-bold text-white">${counterAnalysis.offeredRate.toLocaleString()}</span>
                  </div>
                  <div className="p-2 rounded bg-navy-950 border border-border">
                    <span className="text-[10px] text-zinc-400 block">Operating Cost</span>
                    <span className="font-bold text-zinc-300">${counterAnalysis.estimatedOperatingCost.toLocaleString()}</span>
                  </div>
                  <div className="p-2 rounded bg-navy-950 border border-border">
                    <span className="text-[10px] text-zinc-400 block">Current Margin</span>
                    <span className={`font-bold ${counterAnalysis.isCurrentlyProfitable ? "text-emerald-400" : "text-rose-400"}`}>
                      {counterAnalysis.currentMarginPercent.toFixed(1)}%
                    </span>
                  </div>
                  <div className="p-2 rounded bg-blue-950/40 border border-primary/40">
                    <span className="text-[10px] text-highlight block font-semibold">Suggested Counter</span>
                    <span className="font-bold text-emerald-300">${counterAnalysis.suggestedCounteroffer.toLocaleString()}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Editable Canvas */}
            <div className="rounded-xl border border-border bg-navy-900/60 p-5 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-border">
                <div className="flex items-center gap-2">
                  <BotMessageSquare className="w-4 h-4 text-primary" />
                  <h3 className="text-sm font-bold text-white">{selectedWorkflow.title} — Editable Draft</h3>
                </div>
                <ProvenanceBadge source="CALCULATED" size="sm" />
              </div>

              <textarea
                rows={13}
                value={draftContent}
                onChange={(e) => setDraftContent(e.target.value)}
                className="w-full p-4 rounded-lg bg-navy-950 border border-border text-xs text-white leading-relaxed focus:outline-none focus:border-primary font-mono"
              />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/60">
                <span className="text-xs text-zinc-400">Human authorization required. No communications sent automatically.</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleGenerateBrokerDraft(selectedWorkflow)}
                    disabled={isDrafting}
                    className="px-3 py-2 rounded-lg bg-navy-800 hover:bg-navy-700 text-zinc-200 text-xs font-semibold border border-border transition-all cursor-pointer flex items-center gap-1"
                  >
                    <RotateCcw className={`w-3.5 h-3.5 ${isDrafting ? "animate-spin" : ""}`} />
                    <span>Regenerate</span>
                  </button>

                  <button
                    onClick={() => handleCopyText(draftContent)}
                    className="px-4 py-2 rounded-lg bg-navy-800 hover:bg-navy-700 text-white text-xs font-semibold border border-zinc-700 transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    <span>{copied ? "Copied!" : "Copy"}</span>
                  </button>

                  <button
                    onClick={() => {
                      setSaveContactPerson(brokerName);
                      setSaveAgreedTerms(`$${counterRate} all-in`);
                      setIsSaveModalOpen(true);
                    }}
                    className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold shadow-md shadow-blue-600/20 transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <BookmarkCheck className="w-4 h-4" />
                    <span>Save Draft Record</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODULE 5: AI LOAD TEXT EXTRACTION & RATE CON PARSING */}
      {activeTab === "extract" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Raw Text Input (5 cols) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-4 rounded-xl bg-navy-900/60 border border-border space-y-3">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-primary" />
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                    Paste Broker Text / Rate Con
                  </h3>
                </div>
                <button
                  onClick={loadSampleRateCon}
                  className="text-[11px] text-primary hover:text-highlight cursor-pointer"
                >
                  Load Sample
                </button>
              </div>

              <textarea
                rows={12}
                value={extractRawText}
                onChange={(e) => setExtractRawText(e.target.value)}
                placeholder="Paste raw broker email, DAT/Truckstop load posting, or Rate Confirmation text here (up to 15,000 characters)..."
                className="w-full p-3.5 rounded-lg bg-navy-950 border border-border text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-primary font-mono leading-relaxed"
              />

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-zinc-500">
                  {extractRawText.length.toLocaleString()} / 15,000 characters
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setExtractRawText("");
                      setExtractedLoad(null);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 text-zinc-300 text-xs font-medium cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    onClick={handleExtractLoad}
                    disabled={isExtracting || !extractRawText.trim()}
                    className="px-4 py-1.5 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-md"
                  >
                    {isExtracting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>Extract Attributes</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Extracted Form & Save Action (7 cols) */}
          <div className="lg:col-span-7 space-y-4">
            {extractedLoad ? (
              <div className="p-5 rounded-xl bg-navy-900/60 border border-border space-y-4">
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-sm font-bold text-white">Extracted Load Review</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <ProvenanceBadge source={extractProvider === "GEMINI" ? "AI_EXTRACTED" : "CALCULATED"} size="sm" />
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/20 text-highlight border border-primary/30">
                      Confidence: {extractConfidence}
                    </span>
                  </div>
                </div>

                {/* Missing Fields Warning Banner */}
                {extractMissingFields.length > 0 && (
                  <div className="p-3 rounded-lg bg-amber-950/40 border border-amber-500/30 text-amber-300 text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                    <div>
                      <strong className="block font-semibold">Missing or Unconfirmed Fields:</strong>
                      <span className="text-[11px] text-amber-200">
                        Please review and fill in: {extractMissingFields.join(", ")}.
                      </span>
                    </div>
                  </div>
                )}

                {/* Editable Extracted Form */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-0.5">Reference #</label>
                    <input
                      type="text"
                      value={formRefNumber}
                      onChange={(e) => setFormRefNumber(e.target.value)}
                      className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-0.5">Brokerage Company</label>
                    <input
                      type="text"
                      value={formBrokerage}
                      onChange={(e) => setFormBrokerage(e.target.value)}
                      className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-0.5">Origin (City, State)</label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={formOriginCity}
                        onChange={(e) => setFormOriginCity(e.target.value)}
                        placeholder="City"
                        className="w-2/3 h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                      />
                      <input
                        type="text"
                        value={formOriginState}
                        onChange={(e) => setFormOriginState(e.target.value)}
                        placeholder="ST"
                        maxLength={2}
                        className="w-1/3 h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary uppercase"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-0.5">Destination (City, State)</label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={formDestCity}
                        onChange={(e) => setFormDestCity(e.target.value)}
                        placeholder="City"
                        className="w-2/3 h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                      />
                      <input
                        type="text"
                        value={formDestState}
                        onChange={(e) => setFormDestState(e.target.value)}
                        placeholder="ST"
                        maxLength={2}
                        className="w-1/3 h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary uppercase"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-0.5">Pickup Date & Time Window</label>
                    <div className="flex gap-1.5">
                      <input
                        type="date"
                        value={formPickupDate}
                        onChange={(e) => setFormPickupDate(e.target.value)}
                        className="w-1/2 h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                      />
                      <input
                        type="text"
                        value={formPickupWindow}
                        onChange={(e) => setFormPickupWindow(e.target.value)}
                        placeholder="Time window"
                        className="w-1/2 h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-0.5">Delivery Date & Time Window</label>
                    <div className="flex gap-1.5">
                      <input
                        type="date"
                        value={formDeliveryDate}
                        onChange={(e) => setFormDeliveryDate(e.target.value)}
                        className="w-1/2 h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                      />
                      <input
                        type="text"
                        value={formDeliveryWindow}
                        onChange={(e) => setFormDeliveryWindow(e.target.value)}
                        placeholder="Time window"
                        className="w-1/2 h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-0.5">Equipment Type</label>
                    <select
                      value={formEquipment}
                      onChange={(e) => setFormEquipment(e.target.value as SupportedEquipmentType)}
                      className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                    >
                      {SUPPORTED_EQUIPMENT_TYPES.map((eq) => (
                        <option key={eq} value={eq}>{eq.replace("_", " ")}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-0.5">Offered Rate ($)</label>
                    <input
                      type="number"
                      value={formRate}
                      onChange={(e) => setFormRate(parseFloat(e.target.value) || 0)}
                      className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary font-semibold text-emerald-400"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-0.5">Cargo Weight (lbs)</label>
                    <input
                      type="number"
                      value={formWeight}
                      onChange={(e) => setFormWeight(parseInt(e.target.value, 10) || 0)}
                      className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-0.5">Loaded Distance (miles)</label>
                    <input
                      type="number"
                      value={formMiles}
                      onChange={(e) => setFormMiles(parseFloat(e.target.value) || 0)}
                      className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-border/60 flex items-center justify-between">
                  <span className="text-xs text-zinc-400">
                    Review and confirm values before committing to the SQLite database.
                  </span>
                  <button
                    onClick={handleSaveExtractedLoad}
                    disabled={isSavingExtractedLoad}
                    className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-md shadow-emerald-600/20"
                  >
                    {isSavingExtractedLoad ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookmarkCheck className="w-3.5 h-3.5" />}
                    <span>Save to Active Loads</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-12 text-center text-xs text-zinc-400 rounded-xl bg-navy-900/40 border border-dashed border-border/80">
                <FileSpreadsheet className="w-8 h-8 text-zinc-600 mx-auto mb-2" />
                <p className="font-semibold text-zinc-300">No Extracted Load Active</p>
                <p className="text-[11px] text-zinc-500 mt-1 max-w-sm mx-auto">
                  Paste rate confirmation text or load posting details on the left and click &quot;Extract Attributes&quot; to review structured fields here.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Save Communication Record Modal */}
      <Modal
        isOpen={isSaveModalOpen}
        onClose={() => setIsSaveModalOpen(false)}
        title="Save Approved Communication Record"
        description="Record this communication in the database under authorized organization records."
        icon={<BookmarkCheck className="w-5 h-5 text-primary" />}
      >
        <div className="space-y-4 text-xs">
          <div>
            <label className="text-zinc-300 font-medium block mb-1">Communication Channel</label>
            <select
              value={saveChannel}
              onChange={(e: any) => setSaveChannel(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
            >
              <option value="EMAIL">Email</option>
              <option value="PHONE">Phone Call / Check-Call</option>
              <option value="DAT_MSG">DAT / Truckstop Chat</option>
              <option value="SMS">SMS / Driver Text</option>
            </select>
          </div>

          <div>
            <label className="text-zinc-300 font-medium block mb-1">Contact Person</label>
            <input
              type="text"
              value={saveContactPerson}
              onChange={(e) => setSaveContactPerson(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
              placeholder="e.g. Jason Miller"
            />
          </div>

          <div>
            <label className="text-zinc-300 font-medium block mb-1">Status / Outcome</label>
            <input
              type="text"
              value={saveOutcome}
              onChange={(e) => setSaveOutcome(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
              placeholder="e.g. DRAFT_APPROVED, COUNTEROFFER_SENT"
            />
          </div>

          <div>
            <label className="text-zinc-300 font-medium block mb-1">Agreed Terms / Counteroffer</label>
            <input
              type="text"
              value={saveAgreedTerms}
              onChange={(e) => setSaveAgreedTerms(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
              placeholder="e.g. $2,650 all-in"
            />
          </div>

          <div>
            <label className="text-zinc-300 font-medium block mb-1">Next Follow-Up Date (Optional)</label>
            <input
              type="date"
              value={saveNextFollowUp}
              onChange={(e) => setSaveNextFollowUp(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsSaveModalOpen(false)}
              className="px-4 py-2 rounded-lg bg-navy-800 hover:bg-navy-700 text-zinc-300 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveCommunicationRecord}
              disabled={isSavingRecord}
              className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold cursor-pointer flex items-center gap-1.5"
            >
              {isSavingRecord ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookmarkCheck className="w-3.5 h-3.5" />}
              <span>Confirm & Save</span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
