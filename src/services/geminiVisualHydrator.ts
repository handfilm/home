/**
 * Gemini AI + Cloudflare R2 + IndexedDB Persistent Visual Media Hydrator
 *
 * Pipeline order for every card/studio slot:
 * 1. Instant IndexedDB persistent cache (`hh_gemini_media_vault_v1`) across reloads.
 * 2. Live server-side `@google/genai` image/video generation (`/api/media/hydrate-image` &
 *    `/api/media/hydrate-video`) whenever a paid server API key is configured.
 * 3. Cloudflare R2 media edge lookup (`R2_MEDIA_BASE`) with graceful fallback to bundled
 *    high-resolution photorealistic editorial, macro 316L/leather, BTS rig, and 3D cinema stills.
 *
 * Zero geometric vector wireframe mockups anywhere.
 */

import handFilmPoster from '../assets/images/hand_film_cinematic_poster_1788025510409.jpg';
import b2bLeatherImg from '../assets/images/arutemika_b2b_leather_1788023629277.jpg';
import d2cVaultImg from '../assets/images/d2c_shop_vault_1788023609155.jpg';
import rawxEditorialImg from '../assets/images/rawxos_editorial_hero_1788023645113.jpg';
import studioProjectsImg from '../assets/images/handfilm_studio_projects_1795465511068.jpg';
import adCampaignsImg from '../assets/images/handfilm_ad_campaigns_1795465510343.jpg';
import brandAssetsImg from '../assets/images/handfilm_brand_assets_1795465510908.jpg';
import socialTrendsImg from '../assets/images/handfilm_social_trends_1795465511816.jpg';
import tutorialsImg from '../assets/images/handfilm_tutorials_1795465512209.jpg';
import arutemikaEditorialImg from '../assets/images/cinema_arutemika_editorial_1795743036758.jpg';
import rawxSteelMacroImg from '../assets/images/cinema_rawx_steel_macro_1795743038948.jpg';
import culinaryMacroImg from '../assets/images/cinema_culinary_macro_1795743041147.jpg';
import textileLoomMacroImg from '../assets/images/cinema_textile_loom_macro_1795743042247.jpg';
import studioGapToonImg from '../assets/images/studio_gaptoon_3d_1795813763495.jpg';
import studioGapShotImg from '../assets/images/studio_gapshot_macro_1795813765121.jpg';
import studioBumBitImg from '../assets/images/studio_bumbit_audio_1795813766787.jpg';
import studioGapCutImg from '../assets/images/studio_gapcut_nle_1795813767337.jpg';

import { buildR2MediaUrl, fetchMediaRuntimeStatus } from '../config/apiKeysConfig';

export type HydratedMediaSource = 'gemini' | 'r2' | 'editorial-default';

export interface HydratedMediaRecord {
  readonly slotId: string;
  readonly imageUrl: string;
  readonly videoUrl?: string;
  readonly mimeType: string;
  readonly source: HydratedMediaSource;
  readonly model?: string;
  readonly promptUsed: string;
  readonly hydratedAt: number;
}

export interface StudioVisualSlotSpec {
  readonly slotId: string;
  readonly label: string;
  readonly suite: 'GapToon' | 'GapShot' | 'BumBit' | 'GapCut' | 'Storyboard' | 'Portal';
  readonly r2Key: string;
  readonly defaultImageUrl: string;
  readonly aspectRatio: '16:9' | '4:3' | '9:16' | '1:1';
  readonly prompt: string;
}

export interface BatchHydrationProgress {
  readonly completed: number;
  readonly total: number;
  readonly activeSlotId: string;
  readonly hydratedCount: number;
  readonly mode: HydratedMediaSource;
}

const IDB_NAME = 'hh_gemini_media_vault_v1';
const IDB_VERSION = 1;
const IDB_STORE = 'hydrated_frames';

export const STUDIO_VISUAL_SLOTS: Record<string, StudioVisualSlotSpec> = {
  // Core AI Creative Studio Suites
  gaptoon: {
    slotId: 'gaptoon',
    label: 'GapToon 3D Mode',
    suite: 'GapToon',
    r2Key: 'studio/gaptoon-3d.jpg',
    defaultImageUrl: studioGapToonImg,
    aspectRatio: '16:9',
    prompt:
      '4K Pixar-style 3D animated film workshop in obsidian dark tones, stylized 3D character adjusting a miniature brass-and-steel cinema camera under warm amber-gold and crimson rim lighting, subsurface scattering, ultra-crisp feature animation render, zero text.',
  },
  gapshot: {
    slotId: 'gapshot',
    label: 'GapShot Macro Studio',
    suite: 'GapShot',
    r2Key: 'studio/gapshot-macro.jpg',
    defaultImageUrl: studioGapShotImg,
    aspectRatio: '16:9',
    prompt:
      '4K luxury commercial photography darkroom set, 100mm cinema macro lens on carbon rig photographing a brushed 316L stainless steel mechanical clasp on dark full-grain vegetable-tanned leather, warm amber-gold rim light, chiaroscuro editorial photo, zero text.',
  },
  bumbit: {
    slotId: 'bumbit',
    label: 'BumBit Beat-Sync Console',
    suite: 'BumBit',
    r2Key: 'studio/bumbit-audio.jpg',
    defaultImageUrl: studioBumBitImg,
    aspectRatio: '16:9',
    prompt:
      '4K obsidian audio mastering and beat-sync studio desk, anodized black aluminum mixing console with glowing amber-gold analog VU meters, brushed steel rotary faders, studio condenser microphone in soft crimson rim light, photorealistic editorial photo, zero text.',
  },
  gapcut: {
    slotId: 'gapcut',
    label: 'GapCut NLE Suite',
    suite: 'GapCut',
    r2Key: 'studio/gapcut-nle.jpg',
    defaultImageUrl: studioGapCutImg,
    aspectRatio: '16:9',
    prompt:
      '4K cinematic film editing and color grading suite in dark obsidian tones, metallic grading trackballs in foreground, ultra-wide anamorphic reference display glowing with warm amber-gold cinema footage, moody studio key light, photorealistic photography, zero text.',
  },
  storyboard: {
    slotId: 'storyboard',
    label: 'Storyboard BTS Rig',
    suite: 'Storyboard',
    r2Key: 'studio/storyboard-bts.jpg',
    defaultImageUrl: handFilmPoster,
    aspectRatio: '16:9',
    prompt:
      '4K behind-the-scenes cinema production set, ARRI Alexa Mini LF on motorized dolly rig with 50mm anamorphic lens cutting through volumetric amber-gold and signal crimson studio haze, photorealistic cinema photography, zero text.',
  },

  // 24 HANDS & HEAD Portal Slots
  d2c: {
    slotId: 'd2c',
    label: 'D2C Vault',
    suite: 'Portal',
    r2Key: 'portals/d2c-vault.jpg',
    defaultImageUrl: d2cVaultImg,
    aspectRatio: '16:9',
    prompt:
      '4K luxury obsidian streetwear and full-grain leather vault pedestal bathed in warm amber-gold specular rim spotlight, editorial product photography, zero text.',
  },
  arutemika: {
    slotId: 'arutemika',
    label: 'Arutemika Editorial',
    suite: 'Portal',
    r2Key: 'portals/arutemika-editorial.jpg',
    defaultImageUrl: arutemikaEditorialImg,
    aspectRatio: '16:9',
    prompt:
      '4K high-fashion chiaroscuro studio couture editorial photography, dramatic amber-gold rim light on sculpted dark silk and leather tailoring, Leica 85mm depth of field, zero text.',
  },
  articles: {
    slotId: 'articles',
    label: 'Editorial Archive',
    suite: 'Portal',
    r2Key: 'portals/articles-editorial.jpg',
    defaultImageUrl: rawxEditorialImg,
    aspectRatio: '16:9',
    prompt:
      '4K architectural medium-format editorial photography studio desk with warm tungsten key light and minimalist obsidian lookbook prints, zero text.',
  },
  studio: {
    slotId: 'studio',
    label: 'HANDFILM Studio',
    suite: 'Storyboard',
    r2Key: 'portals/studio-bts.jpg',
    defaultImageUrl: studioGapCutImg,
    aspectRatio: '16:9',
    prompt:
      '4K behind-the-scenes anamorphic cinema camera rig and color grading suite bathed in obsidian shadows, warm amber key light, and subtle crimson backlight, zero text.',
  },
  aural: {
    slotId: 'aural',
    label: 'Aural & BumBit DSP',
    suite: 'BumBit',
    r2Key: 'portals/aural-studio.jpg',
    defaultImageUrl: studioBumBitImg,
    aspectRatio: '16:9',
    prompt:
      '4K dark obsidian acoustic sound design and mastering studio with glowing amber analog VU meters and condenser mic in volumetric rim haze, zero text.',
  },
  textile: {
    slotId: 'textile',
    label: 'Textile 300 GSM Loom',
    suite: 'Portal',
    r2Key: 'portals/textile-loom.jpg',
    defaultImageUrl: textileLoomMacroImg,
    aspectRatio: '16:9',
    prompt:
      '4K extreme 100mm macro editorial photograph of 300 GSM combed cotton warp and weft threads illuminated by warm golden studio backlight, shallow depth of field, zero text.',
  },
  rmg: {
    slotId: 'rmg',
    label: 'RMG Tailored Studio',
    suite: 'Portal',
    r2Key: 'portals/rmg-studio.jpg',
    defaultImageUrl: arutemikaEditorialImg,
    aspectRatio: '16:9',
    prompt:
      '4K heavyweight streetwear and tailored garment editorial photography in dark obsidian studio with dramatic amber rim lighting, zero text.',
  },
  leather: {
    slotId: 'leather',
    label: 'Full-Grain Hide Macro',
    suite: 'GapShot',
    r2Key: 'portals/leather-macro.jpg',
    defaultImageUrl: studioGapShotImg,
    aspectRatio: '16:9',
    prompt:
      '4K ultra-macro studio photography of dark vegetable-tanned full-grain buffalo leather saddle stitching with brushed 316L stainless steel clasp and warm amber specular sheen, zero text.',
  },
  jacket: {
    slotId: 'jacket',
    label: 'Outerwear Craft',
    suite: 'Portal',
    r2Key: 'portals/jacket-craft.jpg',
    defaultImageUrl: b2bLeatherImg,
    aspectRatio: '16:9',
    prompt:
      '4K architectural distressed full-grain leather jacket photographed in dark obsidian studio with warm tungsten rim lighting, editorial fashion still, zero text.',
  },
  jute: {
    slotId: 'jute',
    label: 'Golden Jute Fiber',
    suite: 'Portal',
    r2Key: 'portals/jute-macro.jpg',
    defaultImageUrl: textileLoomMacroImg,
    aspectRatio: '16:9',
    prompt:
      '4K macro photography of natural golden Bangladesh jute woven fiber texture lit by low-angle amber studio light against obsidian dark background, zero text.',
  },
  lingerie: {
    slotId: 'lingerie',
    label: 'Intimates Editorial',
    suite: 'Portal',
    r2Key: 'portals/lingerie-editorial.jpg',
    defaultImageUrl: arutemikaEditorialImg,
    aspectRatio: '16:9',
    prompt:
      '4K haute-couture fine dark satin drape editorial still with warm chiaroscuro rim lighting in an obsidian fashion studio, Leica 85mm bokeh, zero text.',
  },
  bracelets: {
    slotId: 'bracelets',
    label: '316L Steel & Hide',
    suite: 'GapShot',
    r2Key: 'portals/bracelets-316l.jpg',
    defaultImageUrl: rawxSteelMacroImg,
    aspectRatio: '16:9',
    prompt:
      '4K ultra-macro photograph of brushed 316L surgical stainless steel bracelet clasp locked onto full-grain obsidian leather with warm amber specular highlights, zero text.',
  },
  bloom: {
    slotId: 'bloom',
    label: 'Bloom Botanical',
    suite: 'Portal',
    r2Key: 'portals/bloom-botanical.jpg',
    defaultImageUrl: arutemikaEditorialImg,
    aspectRatio: '16:9',
    prompt:
      '4K dramatic golden-hour dark luxury botanical studio still life with sculptural dark foliage and warm amber bokeh rim light, zero text.',
  },
  gym: {
    slotId: 'gym',
    label: 'Gym Kinetic Studio',
    suite: 'Portal',
    r2Key: 'portals/gym-kinetic.jpg',
    defaultImageUrl: adCampaignsImg,
    aspectRatio: '16:9',
    prompt:
      '4K high-contrast obsidian athletic training studio bathed in signal crimson and amber-gold rim lighting, dramatic shadow cinema photography, zero text.',
  },
  agro: {
    slotId: 'agro',
    label: 'Agro Harvest Macro',
    suite: 'Portal',
    r2Key: 'portals/agro-macro.jpg',
    defaultImageUrl: culinaryMacroImg,
    aspectRatio: '16:9',
    prompt:
      '4K golden-hour organic agricultural harvest macro photography with warm specular dew highlights and shallow cinema depth of field, zero text.',
  },
  food: {
    slotId: 'food',
    label: 'Culinary Sizzle Macro',
    suite: 'Portal',
    r2Key: 'portals/food-macro.jpg',
    defaultImageUrl: culinaryMacroImg,
    aspectRatio: '16:9',
    prompt:
      '4K dark luxury culinary macro cinema frame with golden specular highlights and delicate backlit steam rising against dark obsidian slate, zero text.',
  },
  bloomapp: {
    slotId: 'bloomapp',
    label: 'Bloom Dispatch',
    suite: 'Portal',
    r2Key: 'portals/bloom-app.jpg',
    defaultImageUrl: brandAssetsImg,
    aspectRatio: '16:9',
    prompt:
      '4K luxury botanical packaging and sculptural floral arrangement photographed in dark architectural studio with emerald and amber rim light, zero text.',
  },
  apps: {
    slotId: 'apps',
    label: 'GapToon & Apps Core',
    suite: 'GapToon',
    r2Key: 'portals/apps-core.jpg',
    defaultImageUrl: studioGapToonImg,
    aspectRatio: '16:9',
    prompt:
      '4K Pixar-style 3D animated cinema director workshop lit in dark obsidian, warm amber-gold key light, and subtle crimson accents, zero text.',
  },
  note: {
    slotId: 'note',
    label: 'Note Editorial Vault',
    suite: 'Portal',
    r2Key: 'portals/note-vault.jpg',
    defaultImageUrl: tutorialsImg,
    aspectRatio: '16:9',
    prompt:
      '4K minimalist dark architectural writer desk with obsidian matte leather folio, machined brass pen, and warm amber desk lamp pool of light, zero text.',
  },
  picseed: {
    slotId: 'picseed',
    label: 'PicSeed & GapShot Lens',
    suite: 'GapShot',
    r2Key: 'portals/picseed-lens.jpg',
    defaultImageUrl: studioGapShotImg,
    aspectRatio: '16:9',
    prompt:
      '4K precision anamorphic cinema lens glass reflections and brushed 316L macro studio rig photographed in dark obsidian darkroom with amber rim light, zero text.',
  },
  hub: {
    slotId: 'hub',
    label: 'Hub Control Core',
    suite: 'GapCut',
    r2Key: 'portals/hub-control.jpg',
    defaultImageUrl: studioProjectsImg,
    aspectRatio: '16:9',
    prompt:
      '4K dark obsidian architectural cinema control studio with brushed aluminum hardware consoles and warm amber atmospheric lighting, zero text.',
  },
  deeper: {
    slotId: 'deeper',
    label: 'Deeper R&D Lab',
    suite: 'Storyboard',
    r2Key: 'portals/deeper-rd.jpg',
    defaultImageUrl: studioGapCutImg,
    aspectRatio: '16:9',
    prompt:
      '4K futuristic obsidian optics research studio with cinema lenses, dark glass prisms refracting amber and crimson light rays, photorealistic still, zero text.',
  },
  hiya: {
    slotId: 'hiya',
    label: 'Hiya Dispatch Studio',
    suite: 'BumBit',
    r2Key: 'portals/hiya-dispatch.jpg',
    defaultImageUrl: socialTrendsImg,
    aspectRatio: '16:9',
    prompt:
      '4K dark studio broadcast desk with warm amber signal indicator lighting and architectural obsidian acoustics, editorial cinema photography, zero text.',
  },
  me: {
    slotId: 'me',
    label: 'Founder Enclave',
    suite: 'Portal',
    r2Key: 'portals/me-enclave.jpg',
    defaultImageUrl: rawxEditorialImg,
    aspectRatio: '16:9',
    prompt:
      '4K luxury founder atelier desk in dark obsidian stone, brushed steel objects, and full-grain leather folio under dramatic warm amber key light, zero text.',
  },
};

export const CORE_STUDIO_HYDRATION_ORDER: readonly string[] = [
  'storyboard',
  'gapcut',
  'gapshot',
  'bumbit',
  'gaptoon',
] as const;

export function getStudioVisualSlot(slotId: string): StudioVisualSlotSpec {
  const key = slotId.toLowerCase();
  return (
    STUDIO_VISUAL_SLOTS[key] ?? {
      slotId: key,
      label: slotId.toUpperCase(),
      suite: 'Storyboard',
      r2Key: `portals/${key}.jpg`,
      defaultImageUrl: handFilmPoster,
      aspectRatio: '16:9',
      prompt: `4K dark obsidian luxury editorial cinema photography for ${slotId} under warm amber-gold and signal crimson rim lighting, zero text.`,
    }
  );
}

// ─── IndexedDB Persistent Media Cache ────────────────────────────────────────

function openMediaDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'slotId' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadHydratedMediaFromIdb(slotId: string): Promise<HydratedMediaRecord | null> {
  const db = await openMediaDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(slotId.toLowerCase());
      req.onsuccess = () => {
        const value = req.result as HydratedMediaRecord | undefined;
        resolve(value ?? null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadAllHydratedMediaFromIdb(): Promise<Record<string, HydratedMediaRecord>> {
  const db = await openMediaDb();
  if (!db) return {};

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = (req.result as HydratedMediaRecord[] | undefined) ?? [];
        const map: Record<string, HydratedMediaRecord> = {};
        for (const item of list) {
          if (item && typeof item.slotId === 'string' && typeof item.imageUrl === 'string') {
            map[item.slotId] = item;
          }
        }
        resolve(map);
      };
      req.onerror = () => resolve({});
    } catch {
      resolve({});
    }
  });
}

export async function saveHydratedMediaToIdb(record: HydratedMediaRecord): Promise<void> {
  const db = await openMediaDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// ─── Cloudflare R2 Edge Probe ────────────────────────────────────────────────

async function probeR2EdgeAsset(url: string): Promise<boolean> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return false;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 1600);
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      mode: 'cors',
      signal: controller.signal,
    });
    const contentType = res.headers.get('content-type') || '';
    return res.ok && contentType.startsWith('image/');
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

// ─── Single Slot Hydration (IDB -> Server Gemini -> R2 -> High-Res Default) ──

let serverImageQuotaBlocked = false;

export async function hydrateSlotVisual(
  slotId: string,
  options?: { forceRefresh?: boolean; quality?: 'standard' | '4k' }
): Promise<HydratedMediaRecord> {
  const normalizedId = slotId.toLowerCase();
  const spec = getStudioVisualSlot(normalizedId);

  if (!options?.forceRefresh) {
    const cached = await loadHydratedMediaFromIdb(normalizedId);
    if (cached && cached.imageUrl) {
      return cached;
    }
  }

  const runtimeStatus = await fetchMediaRuntimeStatus();

  // 1. Live Server-Side Gemini Image Generation (only when paid key & quota are active on server)
  if (runtimeStatus.geminiServerActive && !serverImageQuotaBlocked) {
    try {
      const response = await fetch('/api/media/hydrate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slotId: normalizedId,
          prompt: spec.prompt,
          aspectRatio: spec.aspectRatio,
          quality: options?.quality ?? 'standard',
        }),
      });

      if (response.ok) {
        const data = (await response.json()) as {
          hydrated?: boolean;
          reason?: string;
          imageUrl?: string;
          mimeType?: string;
          model?: string;
        };
        if (data.reason === 'NO_PAID_KEY') {
          serverImageQuotaBlocked = true;
        } else if (data.hydrated && typeof data.imageUrl === 'string' && data.imageUrl.length > 0) {
          const geminiRecord: HydratedMediaRecord = {
            slotId: normalizedId,
            imageUrl: data.imageUrl,
            mimeType: data.mimeType || 'image/jpeg',
            source: 'gemini',
            model: data.model || runtimeStatus.models.imageFast,
            promptUsed: spec.prompt,
            hydratedAt: Date.now(),
          };
          await saveHydratedMediaToIdb(geminiRecord);
          return geminiRecord;
        }
      } else {
        serverImageQuotaBlocked = true;
      }
    } catch {
      serverImageQuotaBlocked = true;
    }
  }

  // 2. Cloudflare R2 Edge Media Resolution
  const r2Url = buildR2MediaUrl(spec.r2Key);
  const r2Reachable = await probeR2EdgeAsset(r2Url);
  if (r2Reachable) {
    const r2Record: HydratedMediaRecord = {
      slotId: normalizedId,
      imageUrl: r2Url,
      mimeType: 'image/jpeg',
      source: 'r2',
      promptUsed: spec.prompt,
      hydratedAt: Date.now(),
    };
    await saveHydratedMediaToIdb(r2Record);
    return r2Record;
  }

  // 3. High-Resolution Photorealistic Editorial & Cinema Default (cached in IndexedDB)
  const editorialRecord: HydratedMediaRecord = {
    slotId: normalizedId,
    imageUrl: spec.defaultImageUrl,
    mimeType: 'image/jpeg',
    source: 'editorial-default',
    promptUsed: spec.prompt,
    hydratedAt: Date.now(),
  };
  await saveHydratedMediaToIdb(editorialRecord);
  return editorialRecord;
}

// ─── Batch Hydration for All Visible Cards ───────────────────────────────────

export async function hydrateAllPageMedia(
  slotIds: readonly string[],
  onProgress?: (progress: BatchHydrationProgress) => void,
  options?: { forceRefresh?: boolean; quality?: 'standard' | '4k' }
): Promise<Record<string, HydratedMediaRecord>> {
  const uniqueIds = Array.from(new Set(slotIds.map((id) => id.toLowerCase())));
  const results: Record<string, HydratedMediaRecord> = {};
  let completed = 0;

  for (const id of uniqueIds) {
    const record = await hydrateSlotVisual(id, options);
    results[id] = record;
    completed += 1;
    onProgress?.({
      completed,
      total: uniqueIds.length,
      activeSlotId: id,
      hydratedCount: completed,
      mode: record.source,
    });
  }

  return results;
}

// ─── Optional Server-Side Omni Flash Motion Reel Hydration ───────────────────

export async function hydrateSlotMotionVideo(slotId: string): Promise<string | null> {
  const normalizedId = slotId.toLowerCase();
  const existing = await loadHydratedMediaFromIdb(normalizedId);
  if (existing?.videoUrl) {
    return existing.videoUrl;
  }

  const runtimeStatus = await fetchMediaRuntimeStatus();
  if (!runtimeStatus.geminiServerActive) {
    return null;
  }

  const spec = getStudioVisualSlot(normalizedId);
  try {
    const response = await fetch('/api/media/hydrate-video', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slotId: normalizedId,
        prompt: spec.prompt,
        aspectRatio: spec.aspectRatio === '9:16' ? '9:16' : '16:9',
      }),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { hydrated?: boolean; videoUrl?: string };
    if (data.hydrated && typeof data.videoUrl === 'string' && data.videoUrl.length > 0) {
      const updated: HydratedMediaRecord = {
        slotId: normalizedId,
        imageUrl: existing?.imageUrl ?? spec.defaultImageUrl,
        videoUrl: data.videoUrl,
        mimeType: existing?.mimeType ?? 'image/jpeg',
        source: 'gemini',
        model: runtimeStatus.models.video,
        promptUsed: spec.prompt,
        hydratedAt: Date.now(),
      };
      await saveHydratedMediaToIdb(updated);
      return data.videoUrl;
    }
  } catch {
    return null;
  }
  return null;
}

export const PHOTOREALISTIC_STUDIO_ASSETS = {
  gaptoon: studioGapToonImg,
  gapshot: studioGapShotImg,
  bumbit: studioBumBitImg,
  gapcut: studioGapCutImg,
  storyboard: handFilmPoster,
} as const;
// END OF FILE: src/services/geminiVisualHydrator.ts
