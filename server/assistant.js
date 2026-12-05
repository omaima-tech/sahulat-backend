var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { ValidationError } from "./security.js";
let cachedClient = null;
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new ValidationError(
      "AI Personal Assistant is unavailable because GEMINI_API_KEY is not configured in Settings > Secrets.",
      503
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return cachedClient;
}
__name(getGeminiClient, "getGeminiClient");
const VALID_ACTION_TYPES = /* @__PURE__ */ new Set([
  "open_login",
  "open_register_customer",
  "open_register_provider",
  "open_admin_setup",
  "open_booking",
  "navigate_track",
  "navigate_dashboard",
  "scroll_section"
]);
const VALID_SECTIONS = /* @__PURE__ */ new Set([
  "services",
  "specialists",
  "qr-tracking",
  "reviews-report",
  "models-3d",
  "faq"
]);
async function generateAssistantResponse(message, history, ctx) {
  const ai = getGeminiClient();
  const catalogLines = ctx.services.filter((s) => s.active).map(
    (s) => `- ${s._id}: "${s.title}" (${s.category}, $${s.basePriceUsd}, ${s.durationMinutes} min) \u2014 ${s.summary}`
  ).join("\n");
  const authSummary = ctx.authenticatedUser ? `Signed-in user: ${ctx.authenticatedUser.name} (role: ${ctx.authenticatedUser.role}, email: ${ctx.authenticatedUser.email}, verification: ${ctx.authenticatedUser.verificationStatus ?? (ctx.authenticatedUser.verified ? "verified" : "pending")}). Recent bookings (${ctx.userBookings.length}): ${ctx.userBookings.slice(0, 5).map((b) => `${b.code} [${b.serviceTitle} -> ${b.status}]`).join("; ") || "none yet"}.` : "User is currently signed out (guest).";
  const systemInstruction = `You are Sahulat's AI Personal Assistant on the Sahulat Services platform (covering Home Services, Health Appointments, Bills & Civic Concierge, and Home Tutoring in both English and Urdu).
Your job is to help visitors, customers, service providers, and admins with EVERYTHING on the website \u2014 especially signing in, creating accounts, updating user profiles & profile pictures/documents via Cloudinary cloud storage, booking services across Home, Health, Bills, and Tutoring, checking specialist availability slots, tracking bookings via QR code, using end-to-end encrypted (E2EE) chat, and understanding reviews/ratings.

Important platform facts:
- Current route: ${ctx.currentRoute}
- ${authSummary}
- First-run admin claimed: ${ctx.adminClaimed ? "Yes (sign in via Sign In tab)" : "No (First-Run Admin Setup tab is available)"}
- Verified active specialists on platform: ${ctx.verifiedProvidersCount}
- Active Service Catalog (Home, Health, Bills, Tutoring):
${catalogLines || "- No active services currently listed"}

Key platform workflows you should explain accurately when asked:
1. Login & Registration:
   - Sign In: Click "Sign In" and enter registered email + password. Local ECDH P-256 E2EE keys generate automatically in the browser.
   - Customer Registration: Click "Register", select "Customer (Book Care)", provide name, email, password (min 8 chars), and city/area.
   - Provider Registration & Verification: Select "Service Provider", pick specialty (Home, Health, Bills, or Tutoring), service zone, license/trade ID, and attach up to 3 credential documents (PDF/JPG/PNG/WEBP, max 5 MB each). Files are stored in Cloudinary (or local secure vault fallback) and reviewed by an Admin before the Verified badge and job claiming unlock.
   - Admin Access: First-run admin is claimed via "First-Run Admin Setup" tab if not yet claimed; otherwise sign in as Admin on the Sign In tab.
2. Profile, Avatar & Document Storage (Cloudinary):
   - Any signed-in user (customer, provider, or admin) can click "Profile" in the top navigation bar to edit their profile (name, city, phone, preferred Urdu/English language), upload a profile picture, and upload up to 6 documents/IDs stored in Cloudinary.
3. Bilingual Support: Users can switch the platform between English (EN) and Urdu (\u0627\u0631\u062F\u0648) from the top navbar switcher.
4. Dashboards: Three dedicated pages exist \u2014 /dashboard/customer, /dashboard/provider, and /dashboard/admin.
5. Booking & Slot Conflict Prevention: Fixed catalog prices & durations, choose specialist or Open Dispatch, live availability calendar prevents overlapping/blocked/off-hour slots, cancelling frees the slot immediately.
6. Tracking & QR Code: Bookings get sequential tracking codes like SH-2026-0001 and six canonical statuses (Requested, Accepted, On the way, In Progress, Completed, Cancelled) with an append-only timeline synced over WebSockets. Each receipt has a QR code opening /track/CODE with privacy redaction (no street address, medical notes, prices, or private chats exposed).
7. Reviews & Quality Reports: Completed bookings accept one customer rating (1-5 stars) + comment, updating provider averages and aggregated service/area quality reports.

Rules:
- Reply clearly, warmly, and concisely (2-5 short sentences or brief bullets). Match the user's language fluently if they write in Urdu (\u0627\u0631\u062F\u0648), Roman Urdu, or English!
- Never ask the user for API keys or passwords, and never invent fake booking codes or credentials.
- Provide 0 to 3 helpful, context-relevant suggestedActions so the user can click directly to open Sign In, Register (Customer or Provider), First-Run Admin Setup, book a specific catalog service (use exact serviceId from catalog), open QR tracking, jump to their dashboard, or scroll to a landing section (services, specialists, qr-tracking, reviews-report, models-3d, faq).`;
  const recentHistory = history.slice(-8).map((turn) => ({
    role: turn.role === "assistant" ? "model" : "user",
    parts: [{ text: turn.content }]
  }));
  const contents = [
    ...recentHistory,
    {
      role: "user",
      parts: [{ text: message }]
    }
  ];
  const response = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: {
            type: Type.STRING,
            description: "Helpful, concise answer to the user query."
          },
          suggestedActions: {
            type: Type.ARRAY,
            description: "Up to 3 clickable UI actions relevant to the answer.",
            items: {
              type: Type.OBJECT,
              properties: {
                type: {
                  type: Type.STRING,
                  description: "One of: open_login, open_register_customer, open_register_provider, open_admin_setup, open_booking, navigate_track, navigate_dashboard, scroll_section"
                },
                label: {
                  type: Type.STRING,
                  description: "Short 2-4 word button label."
                },
                serviceId: {
                  type: Type.STRING,
                  description: "Exact catalog service ID when type is open_booking."
                },
                bookingCode: {
                  type: Type.STRING,
                  description: "Optional tracking code when type is navigate_track."
                },
                sectionId: {
                  type: Type.STRING,
                  description: "When type is scroll_section: services, specialists, qr-tracking, reviews-report, models-3d, or faq."
                }
              },
              required: ["type", "label"]
            }
          }
        },
        required: ["reply", "suggestedActions"]
      }
    }
  });
  const rawText = (response.text ?? "").trim();
  if (!rawText) {
    throw new Error("Gemini returned an empty assistant response.");
  }
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      reply: rawText,
      suggestedActions: []
    };
  }
  const reply = typeof parsed.reply === "string" && parsed.reply.trim().length > 0 ? parsed.reply.trim() : "I am here to help with sign-in, specialist verification, booking slots, or QR tracking.";
  const validServiceIds = new Set(ctx.services.filter((s) => s.active).map((s) => s._id));
  const rawActions = Array.isArray(parsed.suggestedActions) ? parsed.suggestedActions : [];
  const suggestedActions = [];
  for (const item of rawActions.slice(0, 3)) {
    if (!item || typeof item !== "object") continue;
    const obj = item;
    const type = typeof obj.type === "string" ? obj.type : null;
    const label = typeof obj.label === "string" ? obj.label.trim().slice(0, 48) : "";
    if (!type || !VALID_ACTION_TYPES.has(type) || !label) continue;
    if (type === "open_admin_setup" && ctx.adminClaimed) continue;
    const action = { type, label };
    if (type === "open_booking" && typeof obj.serviceId === "string" && validServiceIds.has(obj.serviceId)) {
      action.serviceId = obj.serviceId;
    }
    if (type === "navigate_track" && typeof obj.bookingCode === "string") {
      const code = obj.bookingCode.trim().toUpperCase();
      if (/^[A-Z0-9-]{4,24}$/.test(code)) {
        action.bookingCode = code;
      }
    }
    if (type === "scroll_section" && typeof obj.sectionId === "string" && VALID_SECTIONS.has(obj.sectionId)) {
      action.sectionId = obj.sectionId;
    }
    suggestedActions.push(action);
  }
  return { reply, suggestedActions };
}
__name(generateAssistantResponse, "generateAssistantResponse");
export {
  generateAssistantResponse
};
