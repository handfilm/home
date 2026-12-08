import express from "express";
import fs from "node:fs/promises";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";

const UPSTREAM_LLMS_TXT_URL = "https://api.handsandhead.com/llms.txt";
const UPSTREAM_SITEMAP_VIDEO_URL = "https://api.handsandhead.com/sitemap-video.xml";
const UPSTREAM_SEO_PROXY_TIMEOUT_MS = 4000;

function buildFallbackVideoSitemapXml(): string {
  const today = new Date().toISOString().slice(0, 10);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
  <url>
    <loc>https://handsandhead.com/#handfilm</loc>
    <lastmod>${today}</lastmod>
    <video:video>
      <video:thumbnail_loc>https://handsandhead.com/og-image.jpg</video:thumbnail_loc>
      <video:title>HANDFILM Studio &amp; GapCut — WebGL2 AI Video &amp; Cinema Reel</video:title>
      <video:description>Flagship browser-native WebGL2 cinema studio uniting HANDFILM, GapCut, GapShot, BumBit, and GapToon under HANDS &amp; HEAD.</video:description>
      <video:player_loc>https://storyboard.handsandhead.com/</video:player_loc>
    </video:video>
  </url>
  <url>
    <loc>https://handsandhead.com/#rawx</loc>
    <lastmod>${today}</lastmod>
    <video:video>
      <video:thumbnail_loc>https://handsandhead.com/og-image.jpg</video:thumbnail_loc>
      <video:title>RAWx — Hide, 316L Steel &amp; Heavyweight Apparel Showcase</video:title>
      <video:description>Full-grain leather, 316L/516SS stainless steel hardware, and 320 GSM Dhaka combed cotton capsules by RAWx and HANDS &amp; HEAD.</video:description>
      <video:player_loc>https://rawx.handsandhead.com/</video:player_loc>
    </video:video>
  </url>
  <url>
    <loc>https://b2b.handsandhead.com/</loc>
    <lastmod>${today}</lastmod>
    <video:video>
      <video:thumbnail_loc>https://handsandhead.com/og-image.jpg</video:thumbnail_loc>
      <video:title>Arutemika &amp; HANDS &amp; HEAD B2B — 7 Industrial Manufacturing &amp; Deliver Wings</video:title>
      <video:description>Direct-from-source Dhaka manufacturing across Textile, RMG, Leather, Jacket, Jute, Lingerie, Bracelets, and Deliver export logistics.</video:description>
      <video:player_loc>https://b2b.handsandhead.com/</video:player_loc>
    </video:video>
  </url>
</urlset>
`;
}

async function fetchUpstreamDiscoveryText(url: string, acceptHeader: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_SEO_PROXY_TIMEOUT_MS);
  try {
    const upstream = await fetch(url, {
      method: "GET",
      headers: {
        Accept: acceptHeader,
        "User-Agent": "handsandhead-web-proxy/1.0",
      },
      signal: controller.signal,
    });
    if (!upstream.ok) return null;
    const text = await upstream.text();
    return text.trim().length > 0 ? text : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface TaskItem {
  id: string;
  title: string;
  description?: string;
  sectionId: string;
  priority: "low" | "medium" | "high" | "urgent";
  status: "todo" | "in_progress" | "done";
  dueDate?: string;
  tags?: string[];
  assignedTo?: string;
  createdAt: string;
  updatedAt: string;
  deviceOrigin: string;
}

interface SectionItem {
  id: string;
  category: string;
  title: string;
  sub: string;
  desc: string;
  url: string;
  dest: string;
  cta: string;
  tex: string;
  accent: string;
  imageUrl?: string;
  isCustom?: boolean;
  displayOrder?: number;
}

interface SyncPayload {
  roomId: string;
  deviceId: string;
  deviceName: string;
  tasks: TaskItem[];
  sections: SectionItem[];
  timestamp: string;
  action?: string;
}

// In-memory room store for seamless cross-device synchronization
const rooms = new Map<string, {
  tasks: TaskItem[];
  sections: SectionItem[];
  devices: Map<string, { name: string; lastSeen: number }>;
  lastUpdated: number;
}>();

// SSE Client listeners mapped by roomId
const sseClients = new Map<string, Set<express.Response>>();

// Full 24-module production ecosystem dataset (synchronized with live handsandhead.com)
const defaultSections: SectionItem[] = [
  {
    id: "d2c",
    category: "01 / COMMERCE",
    title: "D2C SHOP",
    sub: "Hands & Head Consumer Commerce",
    desc: "Direct-to-consumer products, drops, catalogue and WhatsApp-first ordering.",
    url: "d2c.handsandhead.com",
    dest: "https://d2c.handsandhead.com/",
    cta: "ENTER SHOP",
    tex: "tex-commerce",
    accent: "#b14a26",
    displayOrder: 1,
  },
  {
    id: "arutemika",
    category: "02 / COMMERCE",
    title: "ARUTEMIKA",
    sub: "B2B / Corporate / Wholesale Commerce",
    desc: "Dedicated corporate and wholesale procurement environment — sourcing, bulk catalogue, and account ordering.",
    url: "arutemika.handsandhead.com",
    dest: "https://arutemika.handsandhead.com/",
    cta: "ENTER B2B",
    tex: "tex-commerce",
    accent: "#8a5a3a",
    displayOrder: 2,
  },
  {
    id: "articles",
    category: "03 / CONTENT",
    title: "ARTICLES",
    sub: "Ideas, Research & Editorial Dispatches",
    desc: "Long-form essays on industrial systems, technology, design, AI, and culture from the H&H studio.",
    url: "articles.handsandhead.com",
    dest: "https://articles.handsandhead.com/",
    cta: "READ ARTICLES",
    tex: "tex-media",
    accent: "#c79a3d",
    displayOrder: 3,
  },
  {
    id: "studio",
    category: "04 / CONTENT",
    title: "STUDIO",
    sub: "Handfilm & Storyboard WebGL2 Cinema Engine",
    desc: "Browser-based WebGL2 AI Video Platform, NLE Editor, Player, and Cloudflare Video Host for creative direction.",
    url: "storyboard.handsandhead.com",
    dest: "https://storyboard.handsandhead.com/",
    cta: "ENTER STUDIO",
    tex: "tex-film",
    accent: "#E50914",
    displayOrder: 4,
  },
  {
    id: "aural",
    category: "05 / CONTENT",
    title: "AURAL",
    sub: "Sound, Audio & Music Division",
    desc: "Acoustic research, ambient procedural soundscapes, and audio production across the H&H ecosystem.",
    url: "aural.handsandhead.com",
    dest: "https://aural.handsandhead.com/",
    cta: "LISTEN",
    tex: "tex-media",
    accent: "#3f7a72",
    displayOrder: 5,
  },
  {
    id: "textile",
    category: "06 / MANUFACTURING",
    title: "TEXTILE",
    sub: "Fabric, Mills & Material Sourcing",
    desc: "Woven and knit textile sourcing, mill partnerships, and custom fabric development for the H&H B2B wings.",
    url: "b2b.handsandhead.com/#textile",
    dest: "https://b2b.handsandhead.com/#textile",
    cta: "ENTER TEXTILE",
    tex: "tex-manuf",
    accent: "#3a4a5c",
    displayOrder: 6,
  },
  {
    id: "rmg",
    category: "07 / MANUFACTURING",
    title: "RMG",
    sub: "Ready-Made Garments & Heavyweight Streetwear",
    desc: "Direct-from-source garment production, heavyweight streetwear, factory sourcing, and export-ready manufacturing.",
    url: "b2b.handsandhead.com/#rmg",
    dest: "https://b2b.handsandhead.com/#rmg",
    cta: "ENTER RMG",
    tex: "tex-manuf",
    accent: "#4a5562",
    displayOrder: 7,
  },
  {
    id: "leather",
    category: "08 / MANUFACTURING",
    title: "LEATHER",
    sub: "Genuine Leather Goods & Tannery Sourcing",
    desc: "Full-grain hide procurement, audited tannery partnerships, and finished leather-goods production.",
    url: "b2b.handsandhead.com/#leather",
    dest: "https://b2b.handsandhead.com/#leather",
    cta: "ENTER LEATHER",
    tex: "tex-manuf",
    accent: "#7a3b28",
    displayOrder: 8,
  },
  {
    id: "jacket",
    category: "09 / MANUFACTURING",
    title: "JACKET",
    sub: "Custom Outerwear & Jacket Manufacturing",
    desc: "Specialized technical outerwear, leather jackets, and structured coat production within the H&H network.",
    url: "jacket.handsandhead.com",
    dest: "https://jacket.handsandhead.com/",
    cta: "ENTER JACKET",
    tex: "tex-manuf",
    accent: "#35424a",
    displayOrder: 9,
  },
  {
    id: "jute",
    category: "10 / MANUFACTURING",
    title: "JUTE",
    sub: "Jute & Natural Fibre Sourcing",
    desc: "Eco-friendly jute processing, natural fiber woven goods, and sustainable industrial packaging.",
    url: "b2b.handsandhead.com/#jute",
    dest: "https://b2b.handsandhead.com/#jute",
    cta: "ENTER JUTE",
    tex: "tex-jute",
    accent: "#6b5a3c",
    displayOrder: 10,
  },
  {
    id: "lingerie",
    category: "11 / MANUFACTURING",
    title: "LINGERIE",
    sub: "Intimate Apparel Manufacturing",
    desc: "Fine lingerie, intimate apparel engineering, seamless fabrication, and precision assembly.",
    url: "b2b.handsandhead.com/#lingerie",
    dest: "https://b2b.handsandhead.com/#lingerie",
    cta: "ENTER LINGERIE",
    tex: "tex-lingerie",
    accent: "#6a4a55",
    displayOrder: 11,
  },
  {
    id: "bracelets",
    category: "12 / MANUFACTURING",
    title: "BRACELETS",
    sub: "316L/516SS Precision Hardware & Handcrafted Accessories",
    desc: "Architectural stainless-steel 316L/516SS hardware, woven cord bracelets, and bespoke metal accessory fabrication.",
    url: "rawx.handsandhead.com",
    dest: "https://rawx.handsandhead.com/",
    cta: "ENTER BRACELETS",
    tex: "tex-craft",
    accent: "#9c7a4a",
    displayOrder: 12,
  },
  {
    id: "bloom",
    category: "13 / LIFESTYLE",
    title: "BLOOM",
    sub: "Floral & Botanical Division",
    desc: "The floral and botanical arm of Hands & Head — sourcing, sculptural arrangement, and botanical development.",
    url: "bloom.handsandhead.com",
    dest: "https://bloom.handsandhead.com/",
    cta: "ENTER BLOOM",
    tex: "tex-craft",
    accent: "#5c7a5c",
    displayOrder: 13,
  },
  {
    id: "gym",
    category: "14 / LIFESTYLE",
    title: "GYM",
    sub: "Fitness, Performance Gear & Wellness",
    desc: "Athletic performance equipment, wellness protocols, and technical training apparel development.",
    url: "gym.handsandhead.com",
    dest: "https://gym.handsandhead.com/",
    cta: "ENTER GYM",
    tex: "tex-gym",
    accent: "#a4463f",
    displayOrder: 14,
  },
  {
    id: "agro",
    category: "15 / FOOD",
    title: "AGRO",
    sub: "Agriculture & Agro-Processing",
    desc: "Direct agricultural sourcing, farm-to-factory supply chains, and agro-processing operations under H&H.",
    url: "agro.handsandhead.com",
    dest: "https://agro.handsandhead.com/",
    cta: "ENTER AGRO",
    tex: "tex-agro-cat",
    accent: "#6f8c4e",
    displayOrder: 15,
  },
  {
    id: "food",
    category: "16 / FOOD",
    title: "FOOD",
    sub: "Food Production & Distribution",
    desc: "Packaged food product development, quality-certified processing, and cold/dry distribution.",
    url: "food.handsandhead.com",
    dest: "https://food.handsandhead.com/",
    cta: "ENTER FOOD",
    tex: "tex-agro-cat",
    accent: "#b5793a",
    displayOrder: 16,
  },
  {
    id: "bloomapp",
    category: "17 / APPS",
    title: "BLOOM APP",
    sub: "Botanical Ordering & Dispatch App",
    desc: "Digital concierge and rapid floral delivery application for seasonal and bespoke arrangements.",
    url: "bloomapp.handsandhead.com",
    dest: "https://bloomapp.handsandhead.com/",
    cta: "OPEN APP",
    tex: "tex-bloomapp",
    accent: "#5c9a6f",
    displayOrder: 17,
  },
  {
    id: "apps",
    category: "18 / APPS",
    title: "APPS",
    sub: "H&H Software & Utility Cloud",
    desc: "Internal web applications, operational software suites, APIs, and cross-team productivity tools.",
    url: "apps.handsandhead.com",
    dest: "https://apps.handsandhead.com/",
    cta: "VIEW APPS",
    tex: "tex-apps",
    accent: "#6b7f8f",
    displayOrder: 18,
  },
  {
    id: "note",
    category: "19 / APPS",
    title: "NOTE",
    sub: "Notes & Encrypted Writing Workspace",
    desc: "Markdown editor, structured team knowledge repository, and fast local-first writing environment.",
    url: "note.handsandhead.com",
    dest: "https://note.handsandhead.com/",
    cta: "OPEN NOTE",
    tex: "tex-tools",
    accent: "#b0a888",
    displayOrder: 19,
  },
  {
    id: "picseed",
    category: "20 / APPS",
    title: "PICSEED",
    sub: "Image CDN & Visual Tooling Pipeline",
    desc: "Automated media processing, image optimization, and high-fidelity visual asset generation pipelines.",
    url: "picseed.handsandhead.com",
    dest: "https://picseed.handsandhead.com/",
    cta: "OPEN PICSEED",
    tex: "tex-tools",
    accent: "#9a5c8a",
    displayOrder: 20,
  },
  {
    id: "hub",
    category: "21 / APPS",
    title: "HUB",
    sub: "Central Ecosystem Control Spine",
    desc: "Unified command panel, real-time operational telemetry, and cross-portal routing backbone.",
    url: "hub.handsandhead.com",
    dest: "https://hub.handsandhead.com/",
    cta: "ENTER HUB",
    tex: "tex-tools",
    accent: "#3f8a8f",
    displayOrder: 21,
  },
  {
    id: "deeper",
    category: "22 / APPS",
    title: "DEEPER",
    sub: "R&D & Frontier Exploration Lab",
    desc: "In-depth systems research, experimental WebGL interfaces, and next-generation concept incubation.",
    url: "deeper.handsandhead.com",
    dest: "https://deeper.handsandhead.com/",
    cta: "GO DEEPER",
    tex: "tex-tools",
    accent: "#5a5a9c",
    displayOrder: 22,
  },
  {
    id: "hiya",
    category: "23 / APPS",
    title: "HIYA",
    sub: "Low-Latency Messaging & Team Mesh",
    desc: "Peer-to-peer fast messaging, operational dispatches, and real-time status signals across units.",
    url: "hiya.handsandhead.com",
    dest: "https://hiya.handsandhead.com/",
    cta: "SAY HIYA",
    tex: "tex-tools",
    accent: "#c26a5a",
    displayOrder: 23,
  },
  {
    id: "me",
    category: "24 / APPS",
    title: "ME",
    sub: "Founder Profile, Identity & SSO Enclave",
    desc: "Personal profile, single sign-on identity verification, workspace settings, and secure key management.",
    url: "rakib.handsandhead.com",
    dest: "https://rakib.handsandhead.com/",
    cta: "ENTER ME",
    tex: "tex-tools",
    accent: "#8f8f7a",
    displayOrder: 24,
  },
];

// Default initial tasks
const defaultTasks: TaskItem[] = [
  {
    id: "task-1",
    title: "Review WhatsApp checkout integration for D2C Shop",
    description: "Verify mobile payment flow and instant message order confirmations.",
    sectionId: "d2c",
    priority: "high",
    status: "in_progress",
    dueDate: "2026-09-02",
    tags: ["E-Commerce", "Checkout", "Mobile"],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    deviceOrigin: "Master Terminal",
  },
  {
    id: "task-2",
    title: "Arutemika wholesale catalogue sync with ERP",
    description: "Batch import high-volume SKUs and client-specific pricing tier matrix.",
    sectionId: "arutemika",
    priority: "urgent",
    status: "todo",
    dueDate: "2026-09-05",
    tags: ["Wholesale", "Catalog", "API"],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    deviceOrigin: "Master Terminal",
  },
  {
    id: "task-3",
    title: "Publish editorial essay on Industrial Realism & AI",
    description: "Format typography, pull quotes, and Hasselblad 8K medium format plates.",
    sectionId: "articles",
    priority: "medium",
    status: "done",
    dueDate: "2026-08-30",
    tags: ["Editorial", "Design", "Publishing"],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    deviceOrigin: "Master Terminal",
  },
  {
    id: "task-4",
    title: "Configure multi-device sync for mobile field team",
    description: "Scan QR code on tablets and smartphones to enable real-time bidirectional task sync.",
    sectionId: "d2c",
    priority: "high",
    status: "in_progress",
    dueDate: "2026-08-31",
    tags: ["Cross-Device", "Sync", "Ops"],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    deviceOrigin: "Master Terminal",
  },
];

function getOrCreateRoom(roomId: string) {
  const normalized = (roomId || "MAIN-ROOM").toUpperCase().trim();
  if (!rooms.has(normalized)) {
    rooms.set(normalized, {
      tasks: [...defaultTasks],
      sections: [...defaultSections],
      devices: new Map(),
      lastUpdated: Date.now(),
    });
  }
  return { roomId: normalized, room: rooms.get(normalized)! };
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "5mb" }));

  // API: Health check
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", uptime: process.uptime(), timestamp: new Date().toISOString() });
  });

  // API: Optional Gemini AI Cinema Keyframe Hydration Status
  app.get("/api/cinema/status", (_req, res) => {
    const apiKey = process.env.GEMINI_API_KEY || "";
    res.json({ available: apiKey.trim().length > 0 });
  });

  // API: Optional Gemini AI Cinema Keyframe Directive Hydration
  app.post("/api/cinema/hydrate-keyframe", async (req, res) => {
    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      res.status(200).json({ hydrated: false, reason: "NO_SERVER_KEY" });
      return;
    }

    const body = req.body as {
      portalId?: unknown;
      categoryLabel?: unknown;
      portalTitle?: unknown;
      shotStyle?: unknown;
      baseDirective?: unknown;
    };

    const portalId = typeof body.portalId === "string" ? body.portalId.slice(0, 48) : "";
    const categoryLabel = typeof body.categoryLabel === "string" ? body.categoryLabel.slice(0, 48) : "";
    const portalTitle = typeof body.portalTitle === "string" ? body.portalTitle.slice(0, 64) : "";
    const shotStyle = typeof body.shotStyle === "string" ? body.shotStyle.slice(0, 48) : "";
    const baseDirective = typeof body.baseDirective === "string" ? body.baseDirective.slice(0, 220) : "";

    if (!portalId || !portalTitle) {
      res.status(400).json({ hydrated: false, error: "Invalid portal parameters" });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `Return a concise cinematography HUD preset for the HANDS & HEAD portal "${portalTitle}" (${categoryLabel}, style: ${shotStyle}). Base direction: ${baseDirective}. Keep colors harmonized with #09090b Obsidian, #e11d48 Signal Crimson, #f59e0b Amber Gold, or emerald accents.`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              hudTag: { type: Type.STRING, description: "Short uppercase camera HUD tag under 28 chars" },
              lensSpec: { type: Type.STRING, description: "Concise cinema lens & aperture spec under 26 chars" },
              shotDirective: { type: Type.STRING, description: "One crisp editorial cinematography line under 110 chars" },
              primaryHex: { type: Type.STRING, description: "Hex accent color like #e11d48 or #f59e0b" },
              secondaryHex: { type: Type.STRING, description: "Secondary hex accent color" },
            },
            required: ["hudTag", "lensSpec", "shotDirective", "primaryHex", "secondaryHex"],
          },
        },
      });

      const rawText = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawText) as {
        hudTag?: string;
        lensSpec?: string;
        shotDirective?: string;
        primaryHex?: string;
        secondaryHex?: string;
      };

      res.json({ hydrated: true, directive: parsed });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Keyframe hydration failed";
      res.status(502).json({ hydrated: false, error: message });
    }
  });

  // API: Media Engine Runtime Status (Server Gemini + Cloudflare R2 + Model Registry)
  app.get("/api/media/status", (_req, res) => {
    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    const r2MediaBase = (
      process.env.VITE_R2_PUBLIC_URL || "https://api.handsandhead.com/media"
    )
      .trim()
      .replace(/\/+$/, "");

    res.json({
      available: apiKey.length > 0,
      r2MediaBase,
      models: {
        imagePrimary: "gemini-nano-banana-2.1",
        imageFast: "gemini-3.1-flash-lite-image",
        video: "gemini-omni-1.2-flash",
        keyframe: "gemini-4-hydrogen",
      },
    });
  });

  // API: Server-Side Gemini AI Photorealistic Image Hydration (Strict Validation + Paid Key Guard)
  app.post("/api/media/hydrate-image", async (req, res) => {
    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      res.status(200).json({ hydrated: false, reason: "NO_PAID_KEY" });
      return;
    }

    const body = req.body as {
      slotId?: unknown;
      prompt?: unknown;
      aspectRatio?: unknown;
      quality?: unknown;
    };

    const slotId = typeof body.slotId === "string" ? body.slotId.trim().toLowerCase().slice(0, 48) : "";
    const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 480) : "";
    const rawAspect = typeof body.aspectRatio === "string" ? body.aspectRatio.trim() : "16:9";
    const allowedAspects = new Set(["16:9", "4:3", "9:16", "1:1"]);
    const aspectRatio = allowedAspects.has(rawAspect) ? rawAspect : "16:9";
    const quality = body.quality === "4k" ? "4k" : "standard";

    if (!slotId || !/^[a-z0-9_-]+$/.test(slotId) || prompt.length < 12) {
      res.status(400).json({ hydrated: false, error: "Invalid image hydration parameters" });
      return;
    }

    const model = quality === "4k" ? "gemini-nano-banana-2.1" : "gemini-3.1-flash-lite-image";

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });

      const response = await ai.models.generateContent({
        model,
        contents: {
          parts: [{ text: prompt }],
        },
        config: {
          imageConfig:
            quality === "4k"
              ? { aspectRatio, imageSize: "4K" }
              : { aspectRatio },
        },
      });

      const parts = response.candidates?.[0]?.content?.parts ?? [];
      for (const part of parts) {
        const inlineData = part.inlineData;
        if (inlineData && typeof inlineData.data === "string" && inlineData.data.length > 0) {
          const mimeType =
            typeof inlineData.mimeType === "string" && inlineData.mimeType.startsWith("image/")
              ? inlineData.mimeType
              : "image/jpeg";
          res.json({
            hydrated: true,
            slotId,
            imageUrl: `data:${mimeType};base64,${inlineData.data}`,
            mimeType,
            model,
          });
          return;
        }
      }

      res.status(502).json({ hydrated: false, error: "No image data returned by Gemini model" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Image hydration failed";
      res.status(502).json({ hydrated: false, error: message });
    }
  });

  // API: Server-Side Gemini Omni Motion Video Hydration (Interactions API)
  app.post("/api/media/hydrate-video", async (req, res) => {
    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      res.status(200).json({ hydrated: false, reason: "NO_PAID_KEY" });
      return;
    }

    const body = req.body as {
      slotId?: unknown;
      prompt?: unknown;
      aspectRatio?: unknown;
    };

    const slotId = typeof body.slotId === "string" ? body.slotId.trim().toLowerCase().slice(0, 48) : "";
    const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 480) : "";
    const aspectRatio: "16:9" | "9:16" = body.aspectRatio === "9:16" ? "9:16" : "16:9";

    if (!slotId || !/^[a-z0-9_-]+$/.test(slotId) || prompt.length < 12) {
      res.status(400).json({ hydrated: false, error: "Invalid video hydration parameters" });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });

      const interaction = await ai.interactions.create(
        {
          model: "gemini-omni-1.2-flash",
          input: prompt,
          background: false,
          store: false,
          stream: false,
          response_format: {
            type: "video",
            aspect_ratio: aspectRatio,
            duration: "5s",
            resolution: "720p",
          },
        },
        { timeout: 300000 }
      );

      const outputVideo = (
        interaction as unknown as {
          output_video?: { data?: string; mime_type?: string };
        }
      ).output_video;

      if (outputVideo && typeof outputVideo.data === "string" && outputVideo.data.length > 0) {
        const mime =
          typeof outputVideo.mime_type === "string" && outputVideo.mime_type.startsWith("video/")
            ? outputVideo.mime_type
            : "video/mp4";
        res.json({
          hydrated: true,
          slotId,
          videoUrl: `data:${mime};base64,${outputVideo.data}`,
          model: "gemini-omni-1.2-flash",
        });
        return;
      }

      res.status(502).json({ hydrated: false, error: "No video data returned by Gemini Omni model" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Video hydration failed";
      res.status(502).json({ hydrated: false, error: message });
    }
  });

  // API: Get room sync state
  app.get("/api/sync/room/:roomId", (req, res) => {
    const { roomId, room } = getOrCreateRoom(req.params.roomId);
    const deviceId = req.query.deviceId as string;
    const deviceName = req.query.deviceName as string;

    if (deviceId && deviceName) {
      room.devices.set(deviceId, { name: deviceName, lastSeen: Date.now() });
    }

    // Clean up devices inactive for > 2 minutes
    const now = Date.now();
    for (const [id, dev] of room.devices.entries()) {
      if (now - dev.lastSeen > 120000) {
        room.devices.delete(id);
      }
    }

    const connectedDevices = Array.from(room.devices.entries()).map(([id, dev]) => ({
      id,
      name: dev.name,
      lastSeen: dev.lastSeen,
    }));

    res.json({
      success: true,
      roomId,
      tasks: room.tasks,
      sections: room.sections,
      connectedDevices,
      deviceCount: room.devices.size,
      lastUpdated: room.lastUpdated,
    });
  });

  // API: Update room state & broadcast via SSE to all devices in the room
  app.post("/api/sync/room/:roomId", (req, res) => {
    const { roomId, room } = getOrCreateRoom(req.params.roomId);
    const payload: SyncPayload = req.body;

    if (payload.deviceId && payload.deviceName) {
      room.devices.set(payload.deviceId, { name: payload.deviceName, lastSeen: Date.now() });
    }

    if (Array.isArray(payload.tasks)) {
      room.tasks = payload.tasks;
    }

    if (Array.isArray(payload.sections) && payload.sections.length > 0) {
      room.sections = payload.sections;
    }

    room.lastUpdated = Date.now();

    const connectedDevices = Array.from(room.devices.entries()).map(([id, dev]) => ({
      id,
      name: dev.name,
      lastSeen: dev.lastSeen,
    }));

    // Broadcast to SSE clients for this room
    const clients = sseClients.get(roomId);
    if (clients && clients.size > 0) {
      const data = JSON.stringify({
        type: "SYNC_UPDATE",
        roomId,
        tasks: room.tasks,
        sections: room.sections,
        sourceDevice: payload.deviceName || "Peer Device",
        connectedDevices,
        deviceCount: room.devices.size,
        timestamp: new Date().toISOString(),
        action: payload.action || "UPDATE",
      });

      for (const client of clients) {
        client.write(`data: ${data}\n\n`);
      }
    }

    res.json({
      success: true,
      roomId,
      tasksCount: room.tasks.length,
      sectionsCount: room.sections.length,
      deviceCount: room.devices.size,
      lastUpdated: room.lastUpdated,
    });
  });

  // API: SSE Live stream endpoint for instantaneous multi-device sync
  app.get("/api/sync/stream/:roomId", (req, res) => {
    const { roomId, room } = getOrCreateRoom(req.params.roomId);
    const deviceId = (req.query.deviceId as string) || `dev-${Date.now()}`;
    const deviceName = (req.query.deviceName as string) || "Unknown Device";

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");

    if (!sseClients.has(roomId)) {
      sseClients.set(roomId, new Set());
    }
    const clientSet = sseClients.get(roomId)!;
    clientSet.add(res);

    room.devices.set(deviceId, { name: deviceName, lastSeen: Date.now() });

    // Send initial snapshot
    const initialData = JSON.stringify({
      type: "INIT",
      roomId,
      tasks: room.tasks,
      sections: room.sections,
      connectedDevices: Array.from(room.devices.entries()).map(([id, dev]) => ({
        id,
        name: dev.name,
        lastSeen: dev.lastSeen,
      })),
      deviceCount: room.devices.size,
      timestamp: new Date().toISOString(),
    });
    res.write(`data: ${initialData}\n\n`);

    // Keepalive ping every 15 seconds
    const pingInterval = setInterval(() => {
      res.write(`: ping\n\n`);
      if (room.devices.has(deviceId)) {
        room.devices.set(deviceId, { name: deviceName, lastSeen: Date.now() });
      }
    }, 15000);

    req.on("close", () => {
      clearInterval(pingInterval);
      clientSet.delete(res);
      room.devices.delete(deviceId);

      // Broadcast device disconnection
      const remainingData = JSON.stringify({
        type: "DEVICE_LEFT",
        roomId,
        connectedDevices: Array.from(room.devices.entries()).map(([id, dev]) => ({
          id,
          name: dev.name,
          lastSeen: dev.lastSeen,
        })),
        deviceCount: room.devices.size,
      });
      for (const client of clientSet) {
        client.write(`data: ${remainingData}\n\n`);
      }
    });
  });

  // SEO / GEO Discovery Proxy: /llms.txt -> https://api.handsandhead.com/llms.txt (graceful local fallback)
  app.get("/llms.txt", async (_req, res) => {
    const liveBody = await fetchUpstreamDiscoveryText(
      UPSTREAM_LLMS_TXT_URL,
      "text/plain, text/markdown;q=0.9, */*;q=0.5"
    );
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=3600");
    res.setHeader("X-Robots-Tag", "all");

    if (liveBody) {
      res.status(200).send(liveBody);
      return;
    }

    try {
      const localPath = path.join(process.cwd(), "public", "llms.txt");
      const fallbackText = await fs.readFile(localPath, "utf8");
      res.status(200).send(fallbackText);
    } catch {
      res.redirect(302, UPSTREAM_LLMS_TXT_URL);
    }
  });

  // SEO / GEO Video Sitemap Proxy: /sitemap-video.xml -> https://api.handsandhead.com/sitemap-video.xml (graceful fallback)
  app.get("/sitemap-video.xml", async (_req, res) => {
    const liveXml = await fetchUpstreamDiscoveryText(
      UPSTREAM_SITEMAP_VIDEO_URL,
      "application/xml, text/xml;q=0.9, */*;q=0.5"
    );
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=3600");
    res.setHeader("X-Robots-Tag", "all");

    if (liveXml && liveXml.includes("<urlset")) {
      res.status(200).send(liveXml);
      return;
    }

    res.status(200).send(buildFallbackVideoSitemapXml());
  });

  // Vite development middleware vs production static files
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Master OS Server running on port ${PORT}`);
  });
}

startServer();
// END OF FILE: server.ts
