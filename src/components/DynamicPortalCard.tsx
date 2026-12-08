import React, { useState, useEffect, useRef, useMemo } from 'react';
import { ArrowUpRight, Sparkles } from 'lucide-react';
import { SectionItem } from '../types';
import { TranslationDictionary } from '../i18n/translations';
import {
  CinemaRenderMode,
  HydratedKeyframeDirective,
  getPortalCinemaPreset,
  loadCachedKeyframes,
  hydratePortalKeyframe,
} from '../services/cinemaKeyframeService';
import {
  HydratedMediaRecord,
  getStudioVisualSlot,
  hydrateSlotVisual,
} from '../services/geminiVisualHydrator';

export interface DynamicPortalCardProps {
  categoryKey: string;
  categoryLabel: string;
  groupSections: SectionItem[];
  t: TranslationDictionary;
  geminiAvailable: boolean;
  hydratedMediaMap?: Record<string, HydratedMediaRecord>;
  onHydratePortalMedia?: (portalId: string) => Promise<void>;
  onJumpToSection: (e: React.MouseEvent<HTMLAnchorElement>, sectionId: string) => void;
  onSetCursorLabel: (label: string) => void;
}

function drawPortalCinemaCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  t: number,
  mode: CinemaRenderMode,
  primaryHex: string,
  secondaryHex: string
): void {
  ctx.clearRect(0, 0, width, height);

  // Pure photographic volumetric rim-light & optical sheen pass (zero geometric wireframes)
  const drift = Math.sin(t * 0.55);
  const ramp = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(t * 1.15), 2);

  const keyX =
    width * (mode === 'high-fashion' || mode === 'garment-editorial' ? 0.72 + drift * 0.08 : 0.68 + drift * 0.12);
  const keyY = height * (mode === 'culinary-macro' ? 0.68 : 0.24 + Math.cos(t * 0.42) * 0.08);
  const rimGrad = ctx.createRadialGradient(keyX, keyY, 8, keyX, keyY, Math.max(width, height) * 0.75);
  rimGrad.addColorStop(0, `${secondaryHex}34`);
  rimGrad.addColorStop(0.45, `${primaryHex}18`);
  rimGrad.addColorStop(1, 'rgba(9,9,11,0)');
  ctx.fillStyle = rimGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle diagonal optical specular sweep across photographic surface
  const sweepX = (((t * 0.18 * ramp) % 1.6) - 0.3) * width;
  const sheen = ctx.createLinearGradient(sweepX - 90, 0, sweepX + 90, height);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.5, 'rgba(255,236,196,0.14)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, width, height);
}

export default function DynamicPortalCard({
  categoryKey,
  categoryLabel,
  groupSections,
  t,
  geminiAvailable,
  hydratedMediaMap,
  onHydratePortalMedia,
  onJumpToSection,
  onSetCursorLabel,
}: DynamicPortalCardProps) {
  const defaultPortalId = groupSections[0]?.id ?? 'studio';
  const [activePortalId, setActivePortalId] = useState<string>(defaultPortalId);
  const [isVisible, setIsVisible] = useState<boolean>(true);
  const [hydratedMap, setHydratedMap] = useState<Record<string, HydratedKeyframeDirective>>(() =>
    loadCachedKeyframes()
  );
  const [localMediaMap, setLocalMediaMap] = useState<Record<string, HydratedMediaRecord>>({});
  const [isHydrating, setIsHydrating] = useState<boolean>(false);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeSection = useMemo(
    () => groupSections.find((s) => s.id === activePortalId) ?? groupSections[0],
    [groupSections, activePortalId]
  );

  const basePreset = useMemo(
    () => getPortalCinemaPreset(activeSection?.id ?? defaultPortalId),
    [activeSection?.id, defaultPortalId]
  );

  const activeSlotSpec = useMemo(
    () => getStudioVisualSlot(activeSection?.id ?? defaultPortalId),
    [activeSection?.id, defaultPortalId]
  );

  const activeMediaRecord = activeSection
    ? hydratedMediaMap?.[activeSection.id.toLowerCase()] ?? localMediaMap[activeSection.id.toLowerCase()]
    : undefined;

  const activeImageUrl =
    activeMediaRecord?.imageUrl ?? activeSlotSpec.defaultImageUrl ?? basePreset.stillUrl;

  const activeHydrated = activeSection ? hydratedMap[activeSection.id] : undefined;

  const effectiveHudTag = activeHydrated?.hudTag ?? basePreset.hudTag;
  const effectiveLensSpec = activeHydrated?.lensSpec ?? basePreset.lensSpec;
  const effectiveDirective = activeHydrated?.shotDirective ?? basePreset.shotDirective;
  const effectivePrimaryHex = activeHydrated?.primaryHex ?? basePreset.primaryHex;
  const effectiveSecondaryHex = activeHydrated?.secondaryHex ?? basePreset.secondaryHex;

  // Pause off-screen canvases for peak 60fps mobile & desktop efficiency
  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setIsVisible(entry.isIntersecting);
      },
      { threshold: 0.08 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Optional silent Gemini AI Keyframe hydration when server/env key is present
  useEffect(() => {
    if (!geminiAvailable || !activeSection || activeHydrated) return;
    let cancelled = false;
    void hydratePortalKeyframe(activeSection.id, categoryLabel, activeSection.title).then((res) => {
      if (!cancelled && res) {
        setHydratedMap((prev) => ({ ...prev, [res.portalId]: res }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [geminiAvailable, activeSection, activeHydrated, categoryLabel]);

  // 1-Click Hydrate AI Media (IndexedDB + Server Gemini + Cloudflare R2 + 4K Editorial Default)
  const handleManualHydrate = async () => {
    if (!activeSection || isHydrating) return;
    setIsHydrating(true);
    try {
      if (onHydratePortalMedia) {
        await onHydratePortalMedia(activeSection.id);
      } else {
        const record = await hydrateSlotVisual(activeSection.id, { forceRefresh: true });
        setLocalMediaMap((prev) => ({ ...prev, [record.slotId]: record }));
      }
      if (geminiAvailable) {
        const res = await hydratePortalKeyframe(activeSection.id, categoryLabel, activeSection.title);
        if (res) {
          setHydratedMap((prev) => ({ ...prev, [res.portalId]: res }));
        }
      }
    } finally {
      setIsHydrating(false);
    }
  };

  // Live 60FPS HTML5 Canvas Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !isVisible) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(180, Math.floor(rect.width));
      height = Math.max(140, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const loop = (ts: number) => {
      const elapsed = prefersReducedMotion ? 1.2 : ts * 0.001;
      drawPortalCinemaCanvas(
        ctx,
        width,
        height,
        elapsed,
        basePreset.renderMode,
        effectivePrimaryHex,
        effectiveSecondaryHex
      );
      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(loop);
      }
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [isVisible, basePreset.renderMode, effectivePrimaryHex, effectiveSecondaryHex]);

  return (
    <div
      ref={cardRef}
      data-category-card={categoryKey}
      className="rounded-2xl border overflow-hidden flex flex-col justify-between h-full hh-theme-transition group/card"
      style={{
        backgroundColor: 'var(--hh-surface)',
        borderColor: 'var(--hh-border)',
        boxShadow: 'var(--hh-card-shadow)',
      }}
    >
      {/* UPPER SECTION: CATEGORY HEADER + INTERACTIVE PORTAL DIRECTORY LINKS */}
      <div className="p-4 sm:p-5 flex flex-col gap-3">
        <div
          className="flex items-center justify-between gap-2 border-b pb-2.5 font-space-mono text-[11px] uppercase tracking-[0.18em]"
          style={{ borderColor: 'var(--hh-border)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-bold truncate" style={{ color: 'var(--hh-accent-2)' }}>
              {categoryLabel}
            </span>
            <span aria-hidden="true" style={{ color: 'var(--hh-border)' }}>
              ·
            </span>
            <span className="tabular-nums font-bold" style={{ color: 'var(--hh-muted)' }}>
              {String(groupSections.length).padStart(2, '0')}
            </span>
          </div>

          <button
            type="button"
            onClick={() => void handleManualHydrate()}
            disabled={isHydrating}
            title="Hydrate AI Media (Gemini / R2 / IndexedDB Cache)"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[9.5px] font-bold tracking-wider transition-colors cursor-pointer shrink-0"
            style={{
              borderColor: activeMediaRecord ? '#f59e0b' : 'var(--hh-border)',
              color: activeMediaRecord ? '#f59e0b' : 'var(--hh-muted)',
              backgroundColor: 'var(--hh-bg)',
            }}
          >
            <Sparkles className="w-3 h-3" />
            <span>
              {isHydrating
                ? 'HYDRATING...'
                : activeMediaRecord?.source === 'gemini'
                ? 'GEMINI 4K'
                : activeMediaRecord?.source === 'r2'
                ? 'R2 CACHED'
                : activeMediaRecord
                ? 'IDB CACHED'
                : 'HYDRATE AI MEDIA'}
            </span>
          </button>
        </div>

        <ul className="divide-y" style={{ borderColor: 'var(--hh-border)' }}>
          {groupSections.map((sec) => {
            const localized = t.sections[sec.id];
            const title = localized?.title || sec.title;
            const isActiveRow = sec.id === activeSection?.id;

            return (
              <li
                key={sec.id}
                onMouseEnter={() => {
                  setActivePortalId(sec.id);
                  onSetCursorLabel(`${title} ↗`);
                }}
                onFocus={() => setActivePortalId(sec.id)}
                className="group/row relative py-2 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-2.5 rounded-lg px-1.5 -mx-1.5 transition-colors duration-150"
                style={{
                  borderColor: 'var(--hh-border)',
                  backgroundColor: isActiveRow ? 'rgba(245, 158, 11, 0.08)' : 'transparent',
                }}
              >
                <a
                  href={`#${sec.id}`}
                  onClick={(e) => onJumpToSection(e, sec.id)}
                  className="flex items-center gap-2 min-w-0 hover:opacity-95"
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0 transition-transform duration-200"
                    style={{
                      backgroundColor: isActiveRow ? '#f59e0b' : sec.accent,
                      transform: isActiveRow ? 'scale(1.3)' : 'scale(1)',
                    }}
                  />
                  <span
                    className="text-sm font-extrabold tracking-tight truncate"
                    style={{ color: isActiveRow ? 'var(--hh-text)' : 'var(--hh-text)' }}
                  >
                    {title}
                  </span>
                </a>

                <a
                  href={sec.dest}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Visit ${title} at ${sec.url}`}
                  className="font-space-mono text-[10.5px] inline-flex items-center gap-1 shrink-0 transition-colors hover:underline"
                  style={{ color: isActiveRow ? 'var(--hh-accent-2)' : 'var(--hh-muted)' }}
                >
                  <span className="truncate max-w-[165px]">{sec.url}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" style={{ color: sec.accent }} />
                </a>
              </li>
            );
          })}
        </ul>
      </div>

      {/* LOWER STAGE: PHOTOREALISTIC CINEMA VIEWPORT (INDEXEDDB + R2 + GEMINI HYDRATED) */}
      <div className="relative flex-1 min-h-[205px] w-full overflow-hidden border-t bg-[#09090b]" style={{ borderColor: 'var(--hh-border)' }}>
        {/* Crossfading High-Resolution Photorealistic Still */}
        <img
          key={activeImageUrl}
          src={activeImageUrl}
          alt={`${activeSection?.title ?? categoryLabel} photorealistic cinema preview`}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-90 transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/card:scale-[1.06]"
        />

        {/* Measured Cinema Contrast Scrim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(9,9,11,0.40) 0%, rgba(9,9,11,0.16) 42%, rgba(9,9,11,0.88) 100%)',
          }}
        />

        {/* 60FPS Context-Directed HTML5 Canvas Overlay */}
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full z-10"
        />

        {/* Live Telemetry HUD Overlay */}
        <div className="relative z-20 flex flex-col justify-between h-full min-h-[205px] p-4 text-white">
          <div className="flex items-center justify-between gap-2 font-space-mono text-[10px] tracking-[0.14em] uppercase">
            <span className="px-2 py-0.5 rounded bg-black/65 backdrop-blur-md border border-white/15 font-bold text-[#f59e0b] truncate">
              {effectiveHudTag}
            </span>
            <span className="text-zinc-300/90 tabular-nums shrink-0 hidden sm:inline">
              {basePreset.fpsSpec}
            </span>
          </div>

          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-bebas text-2xl tracking-wider uppercase leading-none text-white">
                {t.sections[activeSection?.id ?? '']?.title || activeSection?.title || categoryLabel}
              </span>
              <span className="font-space-mono text-[10px] text-zinc-300 truncate">
                {effectiveLensSpec}
              </span>
            </div>
            <p className="text-xs text-zinc-200/90 leading-snug line-clamp-2 font-medium">
              {effectiveDirective}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
// END OF FILE: src/components/DynamicPortalCard.tsx
