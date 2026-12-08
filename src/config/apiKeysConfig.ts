/**
 * Centralized Runtime Media, Firebase & Cloudflare R2 Configuration
 *
 * Security boundary:
 * - Server-side Gemini API credentials remain strictly in server `process.env.GEMINI_API_KEY`
 *   and are invoked exclusively through Express `/api/media/*` proxy routes.
 * - Client-side config exposes only public/scoped runtime endpoints (`R2_MEDIA_BASE`,
 *   optional `VITE_FIREBASE_API_KEY`) and checks live server hydration readiness.
 */

export interface GeminiMediaModelRegistry {
  readonly imagePrimary: string;
  readonly imageFast: string;
  readonly video: string;
  readonly keyframe: string;
}

export interface MediaRuntimeStatus {
  readonly geminiServerActive: boolean;
  readonly firebaseConfigured: boolean;
  readonly r2MediaBase: string;
  readonly models: GeminiMediaModelRegistry;
  readonly checkedAt: number;
}

type ImportMetaEnvMap = Record<string, string | undefined>;

function readViteEnv(key: string): string {
  const envMap = (import.meta as unknown as { env?: ImportMetaEnvMap }).env;
  const raw = envMap?.[key];
  return typeof raw === 'string' ? raw.trim() : '';
}

export const DEFAULT_R2_MEDIA_BASE = 'https://api.handsandhead.com/media';

export const R2_MEDIA_BASE: string = (
  readViteEnv('VITE_R2_PUBLIC_URL') || DEFAULT_R2_MEDIA_BASE
).replace(/\/+$/, '');

export const FIREBASE_API_KEY: string = readViteEnv('VITE_FIREBASE_API_KEY');

export const FIREBASE_CONFIG = {
  apiKey: FIREBASE_API_KEY,
  authDomain: readViteEnv('VITE_FIREBASE_AUTH_DOMAIN') || 'handsandhead.firebaseapp.com',
  projectId: readViteEnv('VITE_FIREBASE_PROJECT_ID') || 'handsandhead',
  storageBucket: readViteEnv('VITE_FIREBASE_STORAGE_BUCKET') || 'handsandhead.appspot.com',
} as const;

export const GEMINI_MEDIA_MODELS: GeminiMediaModelRegistry = {
  imagePrimary: 'gemini-nano-banana-2.1',
  imageFast: 'gemini-3.1-flash-lite-image',
  video: 'gemini-omni-1.2-flash',
  keyframe: 'gemini-4-hydrogen',
} as const;

export function isFirebaseClientConfigured(): boolean {
  return FIREBASE_API_KEY.length > 0;
}

export function buildR2MediaUrl(relativePath: string): string {
  const cleanPath = relativePath.replace(/^\/+/, '');
  return `${R2_MEDIA_BASE}/${cleanPath}`;
}

let cachedRuntimeStatus: MediaRuntimeStatus | null = null;
let runtimeStatusPromise: Promise<MediaRuntimeStatus> | null = null;

export async function fetchMediaRuntimeStatus(forceRefresh = false): Promise<MediaRuntimeStatus> {
  if (!forceRefresh && cachedRuntimeStatus) {
    return cachedRuntimeStatus;
  }
  if (!forceRefresh && runtimeStatusPromise) {
    return runtimeStatusPromise;
  }

  runtimeStatusPromise = (async (): Promise<MediaRuntimeStatus> => {
    let geminiServerActive = false;
    let r2MediaBase = R2_MEDIA_BASE;
    let models: GeminiMediaModelRegistry = GEMINI_MEDIA_MODELS;

    try {
      const response = await fetch('/api/media/status', {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (response.ok) {
        const data = (await response.json()) as {
          available?: boolean;
          r2MediaBase?: string;
          models?: Partial<GeminiMediaModelRegistry>;
        };
        geminiServerActive = Boolean(data.available);
        if (typeof data.r2MediaBase === 'string' && data.r2MediaBase.trim().length > 0) {
          r2MediaBase = data.r2MediaBase.trim().replace(/\/+$/, '');
        }
        if (data.models) {
          models = {
            imagePrimary: data.models.imagePrimary || GEMINI_MEDIA_MODELS.imagePrimary,
            imageFast: data.models.imageFast || GEMINI_MEDIA_MODELS.imageFast,
            video: data.models.video || GEMINI_MEDIA_MODELS.video,
            keyframe: data.models.keyframe || GEMINI_MEDIA_MODELS.keyframe,
          };
        }
      }
    } catch {
      // Offline or static-edge hosting gracefully falls back to R2 + photorealistic defaults
    }

    const status: MediaRuntimeStatus = {
      geminiServerActive,
      firebaseConfigured: isFirebaseClientConfigured(),
      r2MediaBase,
      models,
      checkedAt: Date.now(),
    };
    cachedRuntimeStatus = status;
    runtimeStatusPromise = null;
    return status;
  })();

  return runtimeStatusPromise;
}
// END OF FILE: src/config/apiKeysConfig.ts
