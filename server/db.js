var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
import fs from "fs";
import path from "path";
import { MongoClient } from "mongodb";
import { formatBookingTrackingCode } from "./security.js";
const DEFAULT_SERVICES = [
  {
    _id: "svc_home_hvac",
    title: "Precision HVAC & Climate Diagnostics",
    titleUr: "\u0627\u06D2 \u0633\u06CC \u0627\u0648\u0631 \u06A9\u0644\u0627\u0626\u0645\u06CC\u0679 \u0633\u0633\u0679\u0645 \u062A\u0634\u062E\u06CC\u0635 \u0648 \u0633\u0631\u0648\u0633",
    category: "home",
    summary: "Full compressor pressure test, coil sanitization, thermostat calibration, and airflow balancing for residential split and central units.",
    summaryUr: "\u06AF\u06BE\u0631\u06CC\u0644\u0648 \u0627\u0633\u067E\u0644\u0679 \u0627\u0648\u0631 \u0633\u06CC\u0646\u0679\u0631\u0644 \u0627\u06D2 \u0633\u06CC \u06A9\u06D2 \u0644\u06CC\u06D2 \u06A9\u0645\u067E\u0631\u06CC\u0633\u0631 \u067E\u0631\u06CC\u0634\u0631 \u0679\u06CC\u0633\u0679\u060C \u06A9\u0648\u0627\u0626\u0644 \u0635\u0641\u0627\u0626\u06CC\u060C \u062A\u06BE\u0631\u0645\u0648\u0633\u0679\u06CC\u0679 \u06A9\u06CC\u0644\u06CC\u0628\u0631\u06CC\u0634\u0646 \u0627\u0648\u0631 \u0627\u06CC\u0626\u0631 \u0641\u0644\u0648 \u0628\u06CC\u0644\u0646\u0633\u0646\u06AF\u06D4",
    durationMinutes: 90,
    basePriceUsd: 55,
    imageUrl: "/src/assets/images/service_home_maintenance_1796538662166.jpg",
    checklist: [
      "Refrigerant pressure & leak inspection",
      "Evaporator & condenser coil wash",
      "Breaker load & voltage verification"
    ],
    checklistUr: [
      "\u0631\u06CC\u0641\u0631\u06CC\u062C\u0631\u06CC\u0646\u0679 \u067E\u0631\u06CC\u0634\u0631 \u0627\u0648\u0631 \u0644\u06CC\u06A9\u06CC\u062C \u06A9\u0627 \u0645\u0639\u0627\u0626\u0646\u06C1",
      "\u0627\u06CC\u0648\u0627\u067E\u0648\u0631\u06CC\u0679\u0631 \u0627\u0648\u0631 \u06A9\u0646\u0688\u06CC\u0646\u0633\u0631 \u06A9\u0648\u0627\u0626\u0644 \u0648\u0627\u0634",
      "\u0628\u0631\u06CC\u06A9\u0631 \u0644\u0648\u0688 \u0627\u0648\u0631 \u0648\u0648\u0644\u0679\u06CC\u062C \u06A9\u06CC \u062A\u0635\u062F\u06CC\u0642"
    ],
    active: true,
    createdAt: "2026-01-10T08:00:00.000Z",
    updatedAt: "2026-01-10T08:00:00.000Z"
  },
  {
    _id: "svc_health_nursing",
    title: "Registered Home Nursing & Vitals Care",
    titleUr: "\u06AF\u06BE\u0631 \u067E\u0631 \u0631\u062C\u0633\u0679\u0631\u0688 \u0646\u0631\u0633\u0646\u06AF \u0627\u0648\u0631 \u0648\u0627\u0626\u0679\u0644\u0632 \u06A9\u06CC\u0626\u0631",
    category: "health",
    summary: "Licensed RN in-home clinical visit covering post-op wound dressing, IV/medication administration, blood pressure & glucose monitoring.",
    summaryUr: "\u0644\u0627\u0626\u0633\u0646\u0633 \u06CC\u0627\u0641\u062A\u06C1 \u0646\u0631\u0633 \u06A9\u06CC \u06AF\u06BE\u0631 \u067E\u0631 \u0648\u0632\u0679: \u0632\u062E\u0645 \u06A9\u06CC \u0645\u0631\u06C1\u0645 \u067E\u0679\u06CC\u060C \u0688\u0631\u067E \u0648 \u0627\u062F\u0648\u06CC\u0627\u062A\u060C \u0628\u0644\u0688 \u067E\u0631\u06CC\u0634\u0631 \u0627\u0648\u0631 \u0634\u0648\u06AF\u0631 \u0645\u0627\u0646\u06CC\u0679\u0631\u0646\u06AF\u06D4",
    durationMinutes: 60,
    basePriceUsd: 65,
    imageUrl: "/src/assets/images/service_health_care_1796538664320.jpg",
    checklist: [
      "12-point vitals & oxygen saturation chart",
      "Sterile dressing or infusion care",
      "Physician-ready digital care summary"
    ],
    checklistUr: [
      "12 \u0646\u06A9\u0627\u062A\u06CC \u0648\u0627\u0626\u0679\u0644\u0632 \u0627\u0648\u0631 \u0622\u06A9\u0633\u06CC\u062C\u0646 \u0644\u06CC\u0648\u0644 \u0686\u0627\u0631\u0679",
      "\u062C\u0631\u0627\u062B\u06CC\u0645 \u0633\u06D2 \u067E\u0627\u06A9 \u0688\u0631\u06CC\u0633\u0646\u06AF \u06CC\u0627 \u0627\u0646\u0641\u06CC\u0648\u0698\u0646 \u06A9\u06CC\u0626\u0631",
      "\u0688\u0627\u06A9\u0679\u0631 \u06A9\u06D2 \u0644\u06CC\u06D2 \u0688\u06CC\u062C\u06CC\u0679\u0644 \u06A9\u06CC\u0626\u0631 \u0631\u067E\u0648\u0631\u0679"
    ],
    active: true,
    createdAt: "2026-01-10T08:00:00.000Z",
    updatedAt: "2026-01-10T08:00:00.000Z"
  },
  {
    _id: "svc_home_sanitization",
    title: "Hospital-Grade Deep Home Sanitization",
    titleUr: "\u06C1\u0633\u067E\u062A\u0627\u0644 \u06AF\u0631\u06CC\u0688 \u0688\u06CC\u067E \u06C1\u0648\u0645 \u0633\u06CC\u0646\u06CC\u0679\u0627\u0626\u0632\u06CC\u0634\u0646",
    category: "home",
    summary: "HEPA filtration, steam upholstery treatment, and non-toxic antimicrobial surface disinfection for allergy-sensitive households.",
    summaryUr: "\u0627\u0644\u0631\u062C\u06CC \u0633\u06D2 \u062D\u0633\u0627\u0633 \u06AF\u06BE\u0631\u0648\u06BA \u06A9\u06D2 \u0644\u06CC\u06D2 \u06C1\u06CC\u067E\u0627 \u0641\u0644\u0679\u0631\u06CC\u0634\u0646\u060C \u0628\u06BE\u0627\u067E \u0633\u06D2 \u0641\u0631\u0646\u06CC\u0686\u0631 \u06A9\u06CC \u0635\u0641\u0627\u0626\u06CC \u0627\u0648\u0631 \u0645\u062D\u0641\u0648\u0638 \u062C\u0631\u0627\u062B\u06CC\u0645 \u06A9\u0634 \u0688\u0633 \u0627\u0646\u0641\u06CC\u06A9\u0634\u0646\u06D4",
    durationMinutes: 150,
    basePriceUsd: 85,
    imageUrl: "/src/assets/images/service_deep_sanitization_1796538664322.jpg",
    checklist: [
      "Medical-grade steam & UV-safe surface prep",
      "Kitchen, bath & high-touch fixture sanitization",
      "HEPA particulate extraction across rooms"
    ],
    checklistUr: [
      "\u0645\u06CC\u0688\u06CC\u06A9\u0644 \u06AF\u0631\u06CC\u0688 \u0627\u0633\u0679\u06CC\u0645 \u0627\u0648\u0631 \u06CC\u0648 \u0648\u06CC \u0645\u062D\u0641\u0648\u0638 \u0635\u0641\u0627\u0626\u06CC",
      "\u06A9\u0686\u0646\u060C \u0628\u0627\u062A\u06BE \u0631\u0648\u0645 \u0627\u0648\u0631 \u062A\u0645\u0627\u0645 \u0633\u0637\u062D\u0648\u06BA \u06A9\u06CC \u062C\u0631\u0627\u062B\u06CC\u0645 \u06A9\u0634\u06CC",
      "\u06A9\u0645\u0631\u0648\u06BA \u0645\u06CC\u06BA \u06C1\u06CC\u067E\u0627 \u0688\u0633\u0679 \u0648 \u0630\u0631\u0627\u062A \u06A9\u06CC \u0635\u0641\u0627\u0626\u06CC"
    ],
    active: true,
    createdAt: "2026-01-10T08:00:00.000Z",
    updatedAt: "2026-01-10T08:00:00.000Z"
  },
  {
    _id: "svc_home_electrical",
    title: "Master Electrical & Panel Safety Audit",
    titleUr: "\u0645\u0627\u0633\u0679\u0631 \u0627\u0644\u06CC\u06A9\u0679\u0631\u06CC\u06A9\u0644 \u0627\u0648\u0631 \u067E\u06CC\u0646\u0644 \u0633\u06CC\u0641\u0679\u06CC \u0622\u0688\u0679",
    category: "home",
    summary: "Thermal imaging circuit audit, earthing resistance check, surge protection installation, and smart breaker troubleshooting.",
    summaryUr: "\u062A\u06BE\u0631\u0645\u0644 \u0627\u0645\u06CC\u062C\u0646\u06AF \u0633\u0631\u06A9\u0679 \u0622\u0688\u0679\u060C \u0627\u0631\u062A\u06BE\u0646\u06AF \u0686\u06CC\u06A9\u060C \u0633\u0631\u062C \u067E\u0631\u0648\u0679\u06CC\u06A9\u0634\u0646 \u062A\u0646\u0635\u06CC\u0628 \u0627\u0648\u0631 \u0627\u0633\u0645\u0627\u0631\u0679 \u0628\u0631\u06CC\u06A9\u0631 \u06A9\u06CC \u0645\u0631\u0645\u062A\u06D4",
    durationMinutes: 75,
    basePriceUsd: 48,
    imageUrl: "/src/assets/images/service_electrical_panel_1796539365502.jpg",
    checklist: [
      "Thermal hotspot scan on distribution board",
      "RCD/GFCI trip timing verification",
      "Load balancing report"
    ],
    checklistUr: [
      "\u0688\u0633\u0679\u0631\u06CC \u0628\u06CC\u0648\u0634\u0646 \u0628\u0648\u0631\u0688 \u06A9\u0627 \u062A\u06BE\u0631\u0645\u0644 \u06C1\u0627\u0679 \u0627\u0633\u067E\u0627\u0679 \u0627\u0633\u06A9\u06CC\u0646",
      "\u0622\u0631 \u0633\u06CC \u0688\u06CC / \u0628\u0631\u06CC\u06A9\u0631 \u0679\u0631\u067E \u0679\u0627\u0626\u0645\u0646\u06AF \u06A9\u06CC \u062C\u0627\u0646\u0686",
      "\u0644\u0648\u0688 \u0628\u06CC\u0644\u0646\u0633\u0646\u06AF \u06A9\u06CC \u0645\u06A9\u0645\u0644 \u0631\u067E\u0648\u0631\u0679"
    ],
    active: true,
    createdAt: "2026-01-10T08:00:00.000Z",
    updatedAt: "2026-01-10T08:00:00.000Z"
  },
  {
    _id: "svc_health_physio",
    title: "In-Home Orthopedic Physiotherapy",
    titleUr: "\u06AF\u06BE\u0631 \u067E\u0631 \u0622\u0631\u062A\u06BE\u0648\u067E\u06CC\u0688\u06A9 \u0641\u0632\u06CC\u0648\u062A\u06BE\u0631\u0627\u067E\u06CC",
    category: "health",
    summary: "One-on-one mobility rehabilitation, posture correction, and guided recovery exercises led by a board-certified physiotherapist.",
    summaryUr: "\u0628\u0648\u0631\u0688 \u0633\u0631\u0679\u06CC\u0641\u0627\u0626\u06CC\u0688 \u0641\u0632\u06CC\u0648\u062A\u06BE\u0631\u0627\u067E\u0633\u0679 \u06A9\u06D2 \u0630\u0631\u06CC\u0639\u06D2 \u06AF\u06BE\u0631 \u067E\u0631 \u062C\u0648\u0691\u0648\u06BA \u06A9\u06CC \u0628\u062D\u0627\u0644\u06CC\u060C \u067E\u0648\u0633\u0686\u0631 \u06A9\u06CC \u062F\u0631\u0633\u062A\u06AF\u06CC \u0627\u0648\u0631 \u0631\u06CC\u06A9\u0648\u0631\u06CC \u0648\u0631\u0632\u0634\u06CC\u06BA\u06D4",
    durationMinutes: 60,
    basePriceUsd: 70,
    imageUrl: "/src/assets/images/service_physio_rehab_1796539365781.jpg",
    checklist: [
      "Joint range-of-motion baseline assessment",
      "Manual myofascial & mobility therapy",
      "Personalized 14-day home exercise plan"
    ],
    checklistUr: [
      "\u062C\u0648\u0691\u0648\u06BA \u06A9\u06CC \u062D\u0631\u06A9\u062A \u06A9\u0627 \u0627\u0628\u062A\u062F\u0627\u0626\u06CC \u0645\u0639\u0627\u0626\u0646\u06C1",
      "\u0645\u06CC\u0646\u0648\u0626\u0644 \u0645\u0648\u0628\u0644\u0679\u06CC \u0627\u0648\u0631 \u0645\u0633\u0644\u0632 \u062A\u06BE\u0631\u0627\u067E\u06CC",
      "14 \u062F\u0646 \u06A9\u0627 \u0630\u0627\u062A\u06CC \u06C1\u0648\u0645 \u0627\u06CC\u06A9\u0633\u0631\u0633\u0627\u0626\u0632 \u067E\u0644\u0627\u0646"
    ],
    active: true,
    createdAt: "2026-01-10T08:00:00.000Z",
    updatedAt: "2026-01-10T08:00:00.000Z"
  },
  {
    _id: "svc_health_diagnostics",
    title: "Home Phlebotomy & Lab Panel Draw",
    titleUr: "\u06AF\u06BE\u0631 \u0633\u06D2 \u062E\u0648\u0646 \u06A9\u06D2 \u0646\u0645\u0648\u0646\u06D2 \u0627\u0648\u0631 \u0644\u06CC\u0628 \u0679\u06CC\u0633\u0679",
    category: "health",
    summary: "Certified phlebotomist doorstep sample collection with cold-chain transport to accredited diagnostic laboratories.",
    summaryUr: "\u0633\u0631\u0679\u06CC\u0641\u0627\u0626\u06CC\u0688 \u0645\u0627\u06C1\u0631 \u06A9\u06D2 \u0630\u0631\u06CC\u0639\u06D2 \u06AF\u06BE\u0631 \u0633\u06D2 \u0645\u062D\u0641\u0648\u0638 \u0633\u06CC\u0645\u067E\u0644 \u06A9\u0644\u06CC\u06A9\u0634\u0646 \u0627\u0648\u0631 \u0645\u0646\u0638\u0648\u0631 \u0634\u062F\u06C1 \u0644\u06CC\u0628\u0627\u0631\u0679\u0631\u06CC \u062A\u06A9 \u06A9\u0648\u0644\u0688 \u0686\u06CC\u0646 \u062A\u0631\u0633\u06CC\u0644\u06D4",
    durationMinutes: 30,
    basePriceUsd: 35,
    imageUrl: "/src/assets/images/service_lab_phlebotomy_1796539365522.jpg",
    checklist: [
      "Barcode-sealed sterile venipuncture kit",
      "Temperature-monitored sample courier",
      "Encrypted lab coordination notice"
    ],
    checklistUr: [
      "\u0628\u0627\u0631\u06A9\u0648\u0688 \u0633\u06CC\u0644\u0688 \u062C\u0631\u0627\u062B\u06CC\u0645 \u0633\u06D2 \u067E\u0627\u06A9 \u0633\u06CC\u0645\u067E\u0644 \u06A9\u0679",
      "\u062F\u0631\u062C\u06C1 \u062D\u0631\u0627\u0631\u062A \u06A9\u0646\u0679\u0631\u0648\u0644\u0688 \u0633\u06CC\u0645\u067E\u0644 \u06A9\u0648\u0631\u06CC\u0626\u0631",
      "\u0645\u062D\u0641\u0648\u0638 \u0688\u06CC\u062C\u06CC\u0679\u0644 \u0644\u06CC\u0628 \u0631\u067E\u0648\u0631\u0679 \u0627\u067E \u0688\u06CC\u0679"
    ],
    active: true,
    createdAt: "2026-01-10T08:00:00.000Z",
    updatedAt: "2026-01-10T08:00:00.000Z"
  },
  {
    _id: "svc_home_plumbing",
    title: "Acoustic Leak & Plumbing Restoration",
    titleUr: "\u067E\u0627\u0646\u06CC \u06A9\u06CC \u0644\u06CC\u06A9\u06CC\u062C \u0627\u0648\u0631 \u067E\u0644\u0645\u0628\u0646\u06AF \u0628\u062D\u0627\u0644\u06CC",
    category: "home",
    summary: "Non-invasive acoustic pipe leak detection, pressure regulator servicing, and concealed valve replacement.",
    summaryUr: "\u0628\u063A\u06CC\u0631 \u062A\u0648\u0691 \u067E\u06BE\u0648\u0691 \u062C\u062F\u06CC\u062F \u0622\u0644\u0627\u062A \u0633\u06D2 \u067E\u0627\u0626\u067E \u0644\u06CC\u06A9\u06CC\u062C \u06A9\u06CC \u062A\u0634\u062E\u06CC\u0635\u060C \u067E\u0631\u06CC\u0634\u0631 \u0631\u06CC\u06AF\u0648\u0644\u06CC\u0679\u0631 \u0627\u0648\u0631 \u0648\u0627\u0644\u0648 \u06A9\u06CC \u0645\u0631\u0645\u062A\u06D4",
    durationMinutes: 90,
    basePriceUsd: 52,
    imageUrl: "/src/assets/images/service_plumbing_acoustic_1796539365819.jpg",
    checklist: [
      "Digital hydrostatic pressure test",
      "Valve, trap & seal integrity check",
      "Water quality TDS & flow verification"
    ],
    checklistUr: [
      "\u0688\u06CC\u062C\u06CC\u0679\u0644 \u06C1\u0627\u0626\u06CC\u0688\u0631\u0648\u0633\u0679\u06CC\u0679\u06A9 \u067E\u0631\u06CC\u0634\u0631 \u0679\u06CC\u0633\u0679",
      "\u0648\u0627\u0644\u0648\u060C \u0679\u0631\u06CC\u067E \u0627\u0648\u0631 \u0633\u06CC\u0644 \u06A9\u06CC \u0645\u0636\u0628\u0648\u0637\u06CC \u06A9\u0627 \u0645\u0639\u0627\u0626\u0646\u06C1",
      "\u067E\u0627\u0646\u06CC \u06A9\u06D2 \u0628\u06C1\u0627\u0624 \u0627\u0648\u0631 \u0679\u06CC \u0688\u06CC \u0627\u06CC\u0633 \u06A9\u06CC \u062C\u0627\u0646\u0686"
    ],
    active: true,
    createdAt: "2026-01-10T08:00:00.000Z",
    updatedAt: "2026-01-10T08:00:00.000Z"
  },
  {
    _id: "svc_health_eldercare",
    title: "Senior Wellness & Mobility Companion",
    titleUr: "\u0628\u0632\u0631\u06AF\u0648\u06BA \u06A9\u06CC \u062F\u06CC\u06A9\u06BE \u0628\u06BE\u0627\u0644 \u0627\u0648\u0631 \u0635\u062D\u062A \u06A9\u06CC \u0645\u0639\u0627\u0648\u0646\u062A",
    category: "health",
    summary: "Structured 4-hour daytime clinical companion visit covering nutrition assistance, medication reminders, and mobility support.",
    summaryUr: "\u0628\u0632\u0631\u06AF\u0648\u06BA \u06A9\u06D2 \u0644\u06CC\u06D2 4 \u06AF\u06BE\u0646\u0679\u06D2 \u06A9\u06CC \u0645\u0627\u06C1\u0631 \u0645\u0639\u0627\u0648\u0646 \u0648\u0632\u0679: \u063A\u0630\u0627\u060C \u0627\u062F\u0648\u06CC\u0627\u062A \u06A9\u06CC \u06CC\u0627\u062F \u062F\u06C1\u0627\u0646\u06CC \u0627\u0648\u0631 \u0686\u0644\u0646\u06D2 \u067E\u06BE\u0631\u0646\u06D2 \u0645\u06CC\u06BA \u0645\u062F\u062F\u06D4",
    durationMinutes: 240,
    basePriceUsd: 95,
    imageUrl: "/src/assets/images/service_eldercare_companion_1796539366394.jpg",
    checklist: [
      "Medication schedule adherence check",
      "Assisted ambulation & hydration tracking",
      "End-of-shift encrypted family note"
    ],
    checklistUr: [
      "\u0627\u062F\u0648\u06CC\u0627\u062A \u06A9\u06D2 \u0634\u06CC\u0688\u0648\u0644 \u06A9\u06CC \u067E\u0627\u0628\u0646\u062F\u06CC \u06A9\u06CC \u0646\u06AF\u0631\u0627\u0646\u06CC",
      "\u0686\u0644\u0646\u06D2 \u067E\u06BE\u0631\u0646\u06D2 \u0627\u0648\u0631 \u06C1\u0627\u0626\u06CC\u0688\u0631\u06CC\u0634\u0646 \u0645\u06CC\u06BA \u0645\u0639\u0627\u0648\u0646\u062A",
      "\u0634\u0641\u0679 \u06A9\u06D2 \u0627\u062E\u062A\u062A\u0627\u0645 \u067E\u0631 \u062E\u0627\u0646\u062F\u0627\u0646 \u06A9\u0648 \u0645\u062D\u0641\u0648\u0638 \u0631\u067E\u0648\u0631\u0679"
    ],
    active: true,
    createdAt: "2026-01-10T08:00:00.000Z",
    updatedAt: "2026-01-10T08:00:00.000Z"
  },
  {
    _id: "svc_bills_utility",
    title: "Utility Bills & Telecom Concierge Desk",
    titleUr: "\u0628\u062C\u0644\u06CC\u060C \u06AF\u06CC\u0633\u060C \u067E\u0627\u0646\u06CC \u0627\u0648\u0631 \u0627\u0646\u0679\u0631\u0646\u06CC\u0679 \u0628\u0644 \u0627\u062F\u0627\u0626\u06CC\u06AF\u06CC",
    category: "bills",
    summary: "Verified doorstep & digital bill settlement for electricity, gas, water, fiber broadband, and recurring household dues with instant stamped receipts.",
    summaryUr: "\u0628\u062C\u0644\u06CC\u060C \u06AF\u06CC\u0633\u060C \u067E\u0627\u0646\u06CC\u060C \u0627\u0646\u0679\u0631\u0646\u06CC\u0679 \u0627\u0648\u0631 \u0645\u0627\u06C1\u0627\u0646\u06C1 \u0628\u0644\u0648\u06BA \u06A9\u06CC \u062A\u0635\u062F\u06CC\u0642 \u0634\u062F\u06C1 \u0627\u062F\u0627\u0626\u06CC\u06AF\u06CC \u0627\u0648\u0631 \u0641\u0648\u0631\u06CC \u0645\u06C1\u0631 \u0634\u062F\u06C1 \u0631\u0633\u06CC\u062F \u06A9\u06CC \u0641\u0631\u0627\u06C1\u0645\u06CC\u06D4",
    durationMinutes: 45,
    basePriceUsd: 18,
    imageUrl: "/src/assets/images/service_bills_payment_1796544613652.jpg",
    checklist: [
      "Verify consumer reference numbers & late-fee waivers",
      "Pay electricity, gas, water, or telecom invoices securely",
      "Deliver stamped digital & printed payment confirmation"
    ],
    checklistUr: [
      "\u0635\u0627\u0631\u0641 \u0631\u06CC\u0641\u0631\u0646\u0633 \u0646\u0645\u0628\u0631 \u0627\u0648\u0631 \u0648\u0627\u062C\u0628\u0627\u062A \u06A9\u06CC \u062A\u0635\u062F\u06CC\u0642",
      "\u0628\u062C\u0644\u06CC\u060C \u06AF\u06CC\u0633\u060C \u067E\u0627\u0646\u06CC \u06CC\u0627 \u0627\u0646\u0679\u0631\u0646\u06CC\u0679 \u0628\u0644 \u06A9\u06CC \u0645\u062D\u0641\u0648\u0638 \u0627\u062F\u0627\u0626\u06CC\u06AF\u06CC",
      "\u062A\u0635\u062F\u06CC\u0642 \u0634\u062F\u06C1 \u0688\u06CC\u062C\u06CC\u0679\u0644 \u0627\u0648\u0631 \u067E\u0631\u0646\u0679 \u0634\u062F\u06C1 \u0631\u0633\u06CC\u062F \u06A9\u06CC \u0641\u0631\u0627\u06C1\u0645\u06CC"
    ],
    active: true,
    createdAt: "2026-01-10T08:00:00.000Z",
    updatedAt: "2026-01-10T08:00:00.000Z"
  },
  {
    _id: "svc_bills_tax_civic",
    title: "Civic Fees, Property Dues & Document Filing",
    titleUr: "\u0645\u06CC\u0648\u0646\u0633\u067E\u0644 \u0641\u06CC\u0633\u060C \u067E\u0631\u0627\u067E\u0631\u0679\u06CC \u0679\u06CC\u06A9\u0633 \u0627\u0648\u0631 \u0686\u0627\u0644\u0627\u0646 \u0633\u0631\u0648\u0633",
    category: "bills",
    summary: "Assisted municipal challan clearance, housing society maintenance dues, and utility meter correction paperwork handled by a vetted liaison.",
    summaryUr: "\u0645\u06CC\u0648\u0646\u0633\u067E\u0644 \u0686\u0627\u0644\u0627\u0646\u060C \u06C1\u0627\u0624\u0633\u0646\u06AF \u0633\u0648\u0633\u0627\u0626\u0679\u06CC \u0641\u06CC\u0633 \u0627\u0648\u0631 \u0645\u06CC\u0679\u0631 \u06CC\u0627 \u067E\u0631\u0627\u067E\u0631\u0679\u06CC \u062F\u0633\u062A\u0627\u0648\u06CC\u0632\u0627\u062A \u06A9\u06CC \u062A\u0635\u062F\u06CC\u0642 \u0634\u062F\u06C1 \u0645\u0639\u0627\u0648\u0646\u062A\u06D4",
    durationMinutes: 90,
    basePriceUsd: 32,
    imageUrl: "/src/assets/images/service_bills_payment_1796544613652.jpg",
    checklist: [
      "Audit municipal challan or property tax assessment",
      "Complete counter submission & fee settlement",
      "Upload scanned official receipt to your Sahulat record"
    ],
    checklistUr: [
      "\u0645\u06CC\u0648\u0646\u0633\u067E\u0644 \u0686\u0627\u0644\u0627\u0646 \u06CC\u0627 \u067E\u0631\u0627\u067E\u0631\u0679\u06CC \u0679\u06CC\u06A9\u0633 \u06A9\u06CC \u062C\u0627\u0646\u0686 \u067E\u0691\u062A\u0627\u0644",
      "\u0645\u062A\u0639\u0644\u0642\u06C1 \u062F\u0641\u062A\u0631 \u0645\u06CC\u06BA \u0641\u06CC\u0633 \u0627\u0648\u0631 \u06A9\u0627\u063A\u0630\u0627\u062A \u062C\u0645\u0639 \u06A9\u0631\u0648\u0627\u0646\u0627",
      "\u0633\u0631\u06A9\u0627\u0631\u06CC \u0631\u0633\u06CC\u062F \u06A9\u06CC \u0627\u0633\u06A9\u06CC\u0646 \u06A9\u0627\u067E\u06CC \u0627\u06A9\u0627\u0624\u0646\u0679 \u0645\u06CC\u06BA \u0627\u067E \u0644\u0648\u0688 \u06A9\u0631\u0646\u0627"
    ],
    active: true,
    createdAt: "2026-01-10T08:00:00.000Z",
    updatedAt: "2026-01-10T08:00:00.000Z"
  },
  {
    _id: "svc_tutoring_stem",
    title: "In-Home Math, Physics & Coding Tutoring",
    titleUr: "\u06AF\u06BE\u0631 \u067E\u0631 \u0631\u06CC\u0627\u0636\u06CC\u060C \u0633\u0627\u0626\u0646\u0633 \u0627\u0648\u0631 \u06A9\u0645\u067E\u06CC\u0648\u0679\u0631 \u0679\u06CC\u0648\u0634\u0646",
    category: "tutoring",
    summary: "Verified subject-specialist academic session for Matric, FSc, O/A Levels, and foundational computer science with weekly progress tracking.",
    summaryUr: "\u0645\u06CC\u0679\u0631\u06A9\u060C \u0627\u06CC\u0641 \u0627\u06CC\u0633 \u0633\u06CC\u060C \u0627\u0648/\u0627\u06D2 \u0644\u06CC\u0648\u0644 \u0627\u0648\u0631 \u06A9\u0645\u067E\u06CC\u0648\u0679\u0631 \u0633\u0627\u0626\u0646\u0633 \u06A9\u06D2 \u0644\u06CC\u06D2 \u0645\u0633\u062A\u0646\u062F \u0627\u0633\u062A\u0627\u062F \u06A9\u06CC \u06AF\u06BE\u0631 \u067E\u0631 \u062E\u0635\u0648\u0635\u06CC \u06A9\u0644\u0627\u0633\u06D4",
    durationMinutes: 90,
    basePriceUsd: 40,
    imageUrl: "/src/assets/images/service_home_tutoring_1796544615024.jpg",
    checklist: [
      "Diagnostic concept check & homework review",
      "Structured problem-solving drills tailored to syllabus",
      "Parent progress summary & practice worksheet"
    ],
    checklistUr: [
      "\u0627\u0633\u0628\u0627\u0642 \u06A9\u06CC \u0641\u06C1\u0645 \u0627\u0648\u0631 \u06C1\u0648\u0645 \u0648\u0631\u06A9 \u06A9\u0627 \u062C\u0627\u0626\u0632\u06C1",
      "\u0646\u0635\u0627\u0628 \u06A9\u06D2 \u0645\u0637\u0627\u0628\u0642 \u0645\u0634\u0642\u06CC \u0633\u0648\u0627\u0644\u0627\u062A \u0627\u0648\u0631 \u062A\u0635\u0648\u0631\u0627\u062A \u06A9\u06CC \u0648\u0636\u0627\u062D\u062A",
      "\u0648\u0627\u0644\u062F\u06CC\u0646 \u06A9\u06D2 \u0644\u06CC\u06D2 \u062A\u0639\u0644\u06CC\u0645\u06CC \u06A9\u0627\u0631\u06A9\u0631\u062F\u06AF\u06CC \u06A9\u06CC \u0631\u067E\u0648\u0631\u0679"
    ],
    active: true,
    createdAt: "2026-01-10T08:00:00.000Z",
    updatedAt: "2026-01-10T08:00:00.000Z"
  },
  {
    _id: "svc_tutoring_languages",
    title: "Bilingual Urdu, English & Exam Prep Coaching",
    titleUr: "\u0627\u0631\u062F\u0648\u060C \u0627\u0646\u06AF\u0644\u0634 \u0627\u0648\u0631 \u0627\u0645\u062A\u062D\u0627\u0646\u06CC \u062A\u06CC\u0627\u0631\u06CC \u06A9\u06CC \u06A9\u0648\u0686\u0646\u06AF",
    category: "tutoring",
    summary: "Personalized reading comprehension, grammar mastery, Urdu composition, and standardized test preparation at home or live online.",
    summaryUr: "\u06AF\u06BE\u0631 \u06CC\u0627 \u0622\u0646 \u0644\u0627\u0626\u0646 \u0627\u0631\u062F\u0648 \u0627\u062F\u0628\u060C \u0627\u0646\u06AF\u0644\u0634 \u06AF\u0631\u0627\u0645\u0631\u060C \u0628\u0648\u0644 \u0686\u0627\u0644 \u0627\u0648\u0631 \u0627\u0645\u062A\u062D\u0627\u0646\u06CC \u062A\u06CC\u0627\u0631\u06CC \u06A9\u06D2 \u0644\u06CC\u06D2 \u0645\u0627\u06C1\u0631 \u0627\u062A\u0627\u0644\u06CC\u0642\u06D4",
    durationMinutes: 60,
    basePriceUsd: 35,
    imageUrl: "/src/assets/images/service_home_tutoring_1796544615024.jpg",
    checklist: [
      "Reading fluency & bilingual writing evaluation",
      "Timed mock quiz & vocabulary building",
      "Weekly study roadmap shared with student"
    ],
    checklistUr: [
      "\u0627\u0631\u062F\u0648 \u0627\u0648\u0631 \u0627\u0646\u06AF\u0631\u06CC\u0632\u06CC \u062A\u062D\u0631\u06CC\u0631 \u0648 \u0645\u0637\u0627\u0644\u0639\u06C1 \u06A9\u06CC \u062C\u0627\u0646\u0686",
      "\u0679\u0627\u0626\u0645\u0688 \u0645\u0627\u06A9 \u06A9\u0648\u0626\u0632 \u0627\u0648\u0631 \u0630\u062E\u06CC\u0631\u06C1 \u0627\u0644\u0641\u0627\u0638 \u0645\u06CC\u06BA \u0627\u0636\u0627\u0641\u06C1",
      "\u0637\u0627\u0644\u0628 \u0639\u0644\u0645 \u06A9\u06D2 \u0644\u06CC\u06D2 \u06C1\u0641\u062A\u06C1 \u0648\u0627\u0631 \u0627\u0633\u0679\u0688\u06CC \u067E\u0644\u0627\u0646"
    ],
    active: true,
    createdAt: "2026-01-10T08:00:00.000Z",
    updatedAt: "2026-01-10T08:00:00.000Z"
  }
];
function mergeDefaultServices(existing) {
  const defaultById = new Map(DEFAULT_SERVICES.map((d) => [d._id, d]));
  const merged = existing.map((svc) => {
    const match = defaultById.get(svc._id);
    if (!match) return svc;
    return {
      ...svc,
      imageUrl: svc.imageUrl || match.imageUrl,
      titleUr: svc.titleUr || match.titleUr,
      summaryUr: svc.summaryUr || match.summaryUr,
      checklistUr: svc.checklistUr && svc.checklistUr.length > 0 ? svc.checklistUr : match.checklistUr
    };
  });
  const seenIds = new Set(merged.map((s) => s._id));
  for (const def of DEFAULT_SERVICES) {
    if (!seenIds.has(def._id)) {
      merged.push(structuredClone(def));
    }
  }
  return merged;
}
__name(mergeDefaultServices, "mergeDefaultServices");
let mongoClient = null;
let mongoDb = null;
let mongoInitPromise = null;
const BACKEND_DIR = path.resolve(import.meta.dirname, "..");
const DATA_FILE = path.resolve(BACKEND_DIR, "data", "sahulat-store.json");
let memoryStore = null;
let fileWritable = true;
function loadFallbackStore() {
  if (memoryStore) return memoryStore;
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, "utf8");
      const parsed = JSON.parse(raw);
      const loadedServices = Array.isArray(parsed.services) && parsed.services.length > 0 ? mergeDefaultServices(parsed.services) : structuredClone(DEFAULT_SERVICES);
      memoryStore = {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        services: loadedServices,
        bookings: Array.isArray(parsed.bookings) ? parsed.bookings : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        audit_logs: Array.isArray(parsed.audit_logs) ? parsed.audit_logs : [],
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        counters: parsed.counters && typeof parsed.counters === "object" ? parsed.counters : {}
      };
      persistFallbackStore();
      return memoryStore;
    }
  } catch {
  }
  memoryStore = {
    users: [],
    services: structuredClone(DEFAULT_SERVICES),
    bookings: [],
    messages: [],
    audit_logs: [],
    notifications: [],
    counters: {}
  };
  persistFallbackStore();
  return memoryStore;
}
__name(loadFallbackStore, "loadFallbackStore");
function persistFallbackStore() {
  if (!memoryStore || !fileWritable) return;
  try {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(memoryStore, null, 2), "utf8");
  } catch {
    fileWritable = false;
  }
}
__name(persistFallbackStore, "persistFallbackStore");
async function getMongoDb() {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) return null;
  if (mongoDb) return mongoDb;
  if (mongoInitPromise) return mongoInitPromise;
  mongoInitPromise = (async () => {
    try {
      const client = new MongoClient(uri, {
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 5e3
      });
      await client.connect();
      const dbName = process.env.MONGODB_DB_NAME?.trim() || "sahulat_platform";
      const db = client.db(dbName);
      await db.collection("users").createIndex({ email: 1 }, { unique: true });
      await db.collection("bookings").createIndex({ code: 1 }, { unique: true });
      await db.collection("bookings").createIndex({ customerId: 1, createdAt: -1 });
      await db.collection("bookings").createIndex({ providerId: 1, status: 1 });
      await db.collection("messages").createIndex({ bookingId: 1, createdAt: 1 });
      await db.collection("audit_logs").createIndex({ createdAt: -1 });
      await db.collection("notifications").createIndex({ userId: 1, createdAt: -1 });
      await db.collection("notifications").createIndex({ userId: 1, read: 1 });
      const servicesCol = db.collection("services");
      const serviceCount = await servicesCol.countDocuments();
      if (serviceCount === 0) {
        await servicesCol.insertMany(structuredClone(DEFAULT_SERVICES));
      } else {
        for (const def of DEFAULT_SERVICES) {
          const existing = await servicesCol.findOne({ _id: def._id });
          if (!existing) {
            await servicesCol.insertOne(structuredClone(def));
          } else if (!existing.titleUr || !existing.summaryUr || !existing.checklistUr?.length) {
            await servicesCol.updateOne(
              { _id: def._id },
              {
                $set: {
                  titleUr: existing.titleUr || def.titleUr,
                  summaryUr: existing.summaryUr || def.summaryUr,
                  checklistUr: existing.checklistUr && existing.checklistUr.length > 0 ? existing.checklistUr : def.checklistUr
                }
              }
            );
          }
        }
      }
      mongoClient = client;
      mongoDb = db;
      return db;
    } catch (err) {
      console.error("MongoDB connection unavailable, continuing with server document store:", err);
      return null;
    }
  })();
  return mongoInitPromise;
}
__name(getMongoDb, "getMongoDb");
async function initDatabase() {
  const db = await getMongoDb();
  if (db) return "mongodb";
  loadFallbackStore();
  return "document-store";
}
__name(initDatabase, "initDatabase");
async function getCollection(name) {
  const db = await getMongoDb();
  if (!db) return null;
  return db.collection(name);
}
__name(getCollection, "getCollection");
const dbRepo = {
  async countAdmins() {
    const col = await getCollection("users");
    if (col) return col.countDocuments({ role: "admin" });
    return loadFallbackStore().users.filter((u) => u.role === "admin").length;
  },
  async findUserByEmail(email) {
    const col = await getCollection("users");
    if (col) return col.findOne({ email });
    return loadFallbackStore().users.find((u) => u.email === email) ?? null;
  },
  async findUserById(id) {
    const col = await getCollection("users");
    if (col) return col.findOne({ _id: id });
    return loadFallbackStore().users.find((u) => u._id === id) ?? null;
  },
  async createUser(doc) {
    const col = await getCollection("users");
    if (col) {
      await col.insertOne(doc);
      return doc;
    }
    const store = loadFallbackStore();
    store.users.push(doc);
    persistFallbackStore();
    return doc;
  },
  async updateUser(id, patch) {
    const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    const col = await getCollection("users");
    if (col) {
      await col.updateOne({ _id: id }, { $set: { ...patch, updatedAt } });
      return col.findOne({ _id: id });
    }
    const store = loadFallbackStore();
    const idx = store.users.findIndex((u) => u._id === id);
    if (idx === -1) return null;
    store.users[idx] = { ...store.users[idx], ...patch, updatedAt };
    persistFallbackStore();
    return store.users[idx];
  },
  async listUsers(filter) {
    const col = await getCollection("users");
    if (col) {
      const query = {};
      if (filter?.role) query.role = filter.role;
      if (typeof filter?.verified === "boolean") query.verified = filter.verified;
      return col.find(query).sort({ createdAt: -1 }).toArray();
    }
    let rows = loadFallbackStore().users;
    if (filter?.role) rows = rows.filter((u) => u.role === filter.role);
    if (typeof filter?.verified === "boolean") rows = rows.filter((u) => u.verified === filter.verified);
    return [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async listServices(activeOnly = true) {
    const col = await getCollection("services");
    if (col) {
      const query = activeOnly ? { active: true } : {};
      return col.find(query).sort({ category: 1, title: 1 }).toArray();
    }
    const rows = loadFallbackStore().services;
    const filtered = activeOnly ? rows.filter((s) => s.active) : rows;
    return [...filtered].sort((a, b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title));
  },
  async getServiceById(id) {
    const col = await getCollection("services");
    if (col) return col.findOne({ _id: id });
    return loadFallbackStore().services.find((s) => s._id === id) ?? null;
  },
  async createService(doc) {
    const col = await getCollection("services");
    if (col) {
      await col.insertOne(doc);
      return doc;
    }
    const store = loadFallbackStore();
    store.services.push(doc);
    persistFallbackStore();
    return doc;
  },
  async updateService(id, patch) {
    const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    const col = await getCollection("services");
    if (col) {
      await col.updateOne({ _id: id }, { $set: { ...patch, updatedAt } });
      return col.findOne({ _id: id });
    }
    const store = loadFallbackStore();
    const idx = store.services.findIndex((s) => s._id === id);
    if (idx === -1) return null;
    store.services[idx] = { ...store.services[idx], ...patch, updatedAt };
    persistFallbackStore();
    return store.services[idx];
  },
  async listAllBookings() {
    const col = await getCollection("bookings");
    if (col) return col.find({}).sort({ createdAt: -1 }).toArray();
    return [...loadFallbackStore().bookings].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async listCustomerBookings(customerId) {
    const col = await getCollection("bookings");
    if (col) return col.find({ customerId }).sort({ createdAt: -1 }).toArray();
    return loadFallbackStore().bookings.filter((b) => b.customerId === customerId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async listProviderBookings(providerId, specialty, verified) {
    const col = await getCollection("bookings");
    if (col) {
      const query = verified && specialty ? {
        $or: [
          { providerId },
          { providerId: null, status: "requested", category: specialty }
        ]
      } : { providerId };
      return col.find(query).sort({ createdAt: -1 }).toArray();
    }
    return loadFallbackStore().bookings.filter(
      (b) => b.providerId === providerId || verified && specialty && b.providerId === null && b.status === "requested" && b.category === specialty
    ).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async listActiveBookingsForProvider(providerId) {
    const activeStatuses = ["requested", "accepted", "en_route", "in_progress"];
    const col = await getCollection("bookings");
    if (col) {
      return col.find({ providerId, status: { $in: activeStatuses } }).sort({ scheduledAt: 1 }).toArray();
    }
    return loadFallbackStore().bookings.filter((b) => b.providerId === providerId && activeStatuses.includes(b.status)).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  },
  async recomputeProviderRating(providerId) {
    const col = await getCollection("bookings");
    const reviewed = col ? await col.find({ providerId, status: "completed", review: { $exists: true } }).toArray() : loadFallbackStore().bookings.filter(
      (b) => b.providerId === providerId && b.status === "completed" && Boolean(b.review)
    );
    const reviewCount = reviewed.length;
    const sum = reviewed.reduce((acc, b) => acc + (b.review?.rating ?? 0), 0);
    const rating = reviewCount > 0 ? Number((sum / reviewCount).toFixed(2)) : 5;
    return this.updateUser(providerId, { rating, reviewCount });
  },
  async getBookingById(id) {
    const col = await getCollection("bookings");
    if (col) return col.findOne({ _id: id });
    return loadFallbackStore().bookings.find((b) => b._id === id) ?? null;
  },
  async getBookingByCode(code) {
    const normalized = code.trim().toUpperCase();
    const col = await getCollection("bookings");
    if (col) return col.findOne({ code: normalized });
    return loadFallbackStore().bookings.find((b) => b.code.toUpperCase() === normalized) ?? null;
  },
  async nextBookingCode(year = (/* @__PURE__ */ new Date()).getUTCFullYear()) {
    const counterId = `booking_${year}`;
    const prefix = `SH-${year}-`;
    const col = await getCollection("bookings");
    const db = await getMongoDb();
    if (db && col) {
      const countersCol = db.collection("counters");
      const existingCounter = await countersCol.findOne({ _id: counterId });
      if (!existingCounter) {
        const existingBookings = await col.find({ code: { $regex: `^SH-${year}-\\d+$` } }, { projection: { code: 1 } }).toArray();
        let maxSeq = 0;
        for (const b of existingBookings) {
          const seqPart = Number(b.code.slice(prefix.length));
          if (Number.isFinite(seqPart) && seqPart > maxSeq) {
            maxSeq = seqPart;
          }
        }
        await countersCol.updateOne(
          { _id: counterId },
          { $setOnInsert: { seq: maxSeq } },
          { upsert: true }
        );
      }
      const nextCounter = await countersCol.findOneAndUpdate(
        { _id: counterId },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: "after" }
      );
      const seq = nextCounter?.seq ?? 1;
      return formatBookingTrackingCode(year, seq);
    }
    const store = loadFallbackStore();
    if (!store.counters) store.counters = {};
    let currentSeq = store.counters[counterId] ?? 0;
    for (const b of store.bookings) {
      if (b.code.startsWith(prefix)) {
        const seqPart = Number(b.code.slice(prefix.length));
        if (Number.isFinite(seqPart) && seqPart > currentSeq) {
          currentSeq = seqPart;
        }
      }
    }
    const nextSeq = currentSeq + 1;
    store.counters[counterId] = nextSeq;
    persistFallbackStore();
    return formatBookingTrackingCode(year, nextSeq);
  },
  async createBooking(doc) {
    const col = await getCollection("bookings");
    if (col) {
      await col.insertOne(doc);
      return doc;
    }
    const store = loadFallbackStore();
    store.bookings.push(doc);
    persistFallbackStore();
    return doc;
  },
  async claimBookingAtomically(bookingId, providerId, providerName, specialty) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const timelineEntry = {
      status: "accepted",
      actorId: providerId,
      actorRole: "provider",
      actorName: providerName,
      note: `Accepted by ${providerName}`,
      timestamp: now
    };
    const col = await getCollection("bookings");
    if (col) {
      const res = await col.findOneAndUpdate(
        {
          _id: bookingId,
          status: "requested",
          category: specialty,
          $or: [{ providerId: null }, { providerId }]
        },
        {
          $set: {
            providerId,
            providerName,
            status: "accepted",
            updatedAt: now
          },
          $push: { timeline: timelineEntry }
        },
        { returnDocument: "after" }
      );
      return res ?? null;
    }
    const store = loadFallbackStore();
    const idx = store.bookings.findIndex(
      (b) => b._id === bookingId && b.status === "requested" && b.category === specialty && (b.providerId === null || b.providerId === providerId)
    );
    if (idx === -1) return null;
    const current = store.bookings[idx];
    const updated = {
      ...current,
      providerId,
      providerName,
      status: "accepted",
      updatedAt: now,
      timeline: [...current.timeline, timelineEntry]
    };
    store.bookings[idx] = updated;
    persistFallbackStore();
    return updated;
  },
  async transitionBookingStatus(id, expectedStatus, nextStatus, timelineEntry) {
    const updatedAt = timelineEntry.timestamp;
    const col = await getCollection("bookings");
    if (col) {
      const res = await col.findOneAndUpdate(
        { _id: id, status: expectedStatus },
        {
          $set: { status: nextStatus, updatedAt },
          $push: { timeline: timelineEntry }
        },
        { returnDocument: "after" }
      );
      return res ?? null;
    }
    const store = loadFallbackStore();
    const idx = store.bookings.findIndex((b) => b._id === id && b.status === expectedStatus);
    if (idx === -1) return null;
    const current = store.bookings[idx];
    const updated = {
      ...current,
      status: nextStatus,
      updatedAt,
      timeline: [...current.timeline, timelineEntry]
    };
    store.bookings[idx] = updated;
    persistFallbackStore();
    return updated;
  },
  async saveBookingReview(id, review) {
    const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    const col = await getCollection("bookings");
    if (col) {
      const res = await col.findOneAndUpdate(
        { _id: id, status: "completed", review: { $exists: false } },
        { $set: { review, updatedAt } },
        { returnDocument: "after" }
      );
      return res ?? null;
    }
    const store = loadFallbackStore();
    const idx = store.bookings.findIndex((b) => b._id === id);
    if (idx === -1 || store.bookings[idx].status !== "completed" || store.bookings[idx].review) {
      return null;
    }
    store.bookings[idx] = { ...store.bookings[idx], review, updatedAt };
    persistFallbackStore();
    return store.bookings[idx];
  },
  async listMessagesByBooking(bookingId) {
    const col = await getCollection("messages");
    if (col) return col.find({ bookingId }).sort({ createdAt: 1 }).toArray();
    return loadFallbackStore().messages.filter((m) => m.bookingId === bookingId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },
  async createMessage(doc) {
    const col = await getCollection("messages");
    if (col) {
      await col.insertOne(doc);
      return doc;
    }
    const store = loadFallbackStore();
    store.messages.push(doc);
    persistFallbackStore();
    return doc;
  },
  async appendAuditLog(doc) {
    const col = await getCollection("audit_logs");
    if (col) {
      await col.insertOne(doc);
      return;
    }
    const store = loadFallbackStore();
    store.audit_logs.unshift(doc);
    if (store.audit_logs.length > 500) {
      store.audit_logs = store.audit_logs.slice(0, 500);
    }
    persistFallbackStore();
  },
  async listAuditLogs(limit = 100) {
    const col = await getCollection("audit_logs");
    if (col) return col.find({}).sort({ createdAt: -1 }).limit(limit).toArray();
    return loadFallbackStore().audit_logs.slice(0, limit);
  },
  async createNotifications(docs) {
    if (docs.length === 0) return [];
    const col = await getCollection("notifications");
    if (col) {
      await col.insertMany(docs);
      return docs;
    }
    const store = loadFallbackStore();
    store.notifications.unshift(...docs);
    if (store.notifications.length > 2e3) {
      store.notifications = store.notifications.slice(0, 2e3);
    }
    persistFallbackStore();
    return docs;
  },
  async listUserNotifications(userId, limit = 40) {
    const col = await getCollection("notifications");
    if (col) {
      const [notifications, unreadCount] = await Promise.all([
        col.find({ userId }).sort({ createdAt: -1 }).limit(limit).toArray(),
        col.countDocuments({ userId, read: false })
      ]);
      return { notifications, unreadCount };
    }
    const store = loadFallbackStore();
    const allForUser = store.notifications.filter((n) => n.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      notifications: allForUser.slice(0, limit),
      unreadCount: allForUser.filter((n) => !n.read).length
    };
  },
  async markNotificationRead(notificationId, userId) {
    const readAt = (/* @__PURE__ */ new Date()).toISOString();
    const col = await getCollection("notifications");
    if (col) {
      const updated2 = await col.findOneAndUpdate(
        { _id: notificationId, userId },
        { $set: { read: true, readAt } },
        { returnDocument: "after" }
      );
      if (!updated2) return null;
      const unreadCount2 = await col.countDocuments({ userId, read: false });
      return { notification: updated2, unreadCount: unreadCount2 };
    }
    const store = loadFallbackStore();
    const idx = store.notifications.findIndex(
      (n) => n._id === notificationId && n.userId === userId
    );
    if (idx === -1) return null;
    const current = store.notifications[idx];
    const updated = current.read ? current : { ...current, read: true, readAt };
    store.notifications[idx] = updated;
    persistFallbackStore();
    const unreadCount = store.notifications.filter((n) => n.userId === userId && !n.read).length;
    return { notification: updated, unreadCount };
  },
  async markAllNotificationsRead(userId) {
    const readAt = (/* @__PURE__ */ new Date()).toISOString();
    const col = await getCollection("notifications");
    if (col) {
      const res = await col.updateMany(
        { userId, read: false },
        { $set: { read: true, readAt } }
      );
      return res.modifiedCount;
    }
    const store = loadFallbackStore();
    let count = 0;
    store.notifications = store.notifications.map((n) => {
      if (n.userId === userId && !n.read) {
        count += 1;
        return { ...n, read: true, readAt };
      }
      return n;
    });
    if (count > 0) persistFallbackStore();
    return count;
  },
  async close() {
    if (mongoClient) {
      await mongoClient.close();
      mongoClient = null;
      mongoDb = null;
    }
  }
};
export {
  dbRepo,
  getCollection,
  initDatabase
};
