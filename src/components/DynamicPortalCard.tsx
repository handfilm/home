import React, { useState, useEffect, useRef, useMemo } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { SectionItem } from '../types';
import { TranslationDictionary } from '../i18n/translations';
import {
  CinemaRenderMode,
  getPortalCinemaPreset,
} from '../services/cinemaKeyframeService';
import { getStudioVisualSlot } from '../services/geminiVisualHydrator';

export interface DynamicPortalCardProps {
  categoryKey: string;
  categoryLabel: string;
  groupSections: SectionItem[];
  t: TranslationDictionary;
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
  onJumpToSection,
  onSetCursorLabel,
}: DynamicPortalCardProps) {
  const defaultPortalId = groupSections[0]?.id ?? 'studio';
  const [activePortalId, setActivePortalId] = useState<string>(defaultPortalId);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [isVisible, setIsVisible] = useState<boolean>(true);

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

  const activeImageUrl = activeSlotSpec.defaultImageUrl ?? basePreset.stillUrl;
  const activeLocalized = activeSection ? t.sections[activeSection.id] : undefined;
  const activeTitle = activeLocalized?.title || activeSection?.title || categoryLabel;
  const activeDesc = activeLocalized?.desc || activeSection?.desc || basePreset.shotDirective;
  const countBadge = `${categoryLabel} · ${String(groupSections.length).padStart(2, '0')}`;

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
        basePreset.primaryHex,
        basePreset.secondaryHex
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
  }, [isVisible, basePreset.renderMode, basePreset.primaryHex, basePreset.secondaryHex]);

  return (
    <article
      ref={cardRef}
      data-category-card={categoryKey}
      onClick={() => setIsExpanded((prev) => !prev)}
      onMouseEnter={() => onSetCursorLabel(`${categoryLabel} ↗`)}
      onMouseLeave={() => setIsExpanded(false)}
      aria-expanded={isExpanded}
      className="group/card relative aspect-[4/3] min-h-[340px] w-full rounded-2xl overflow-hidden border bg-[#0a0a0a] cursor-pointer hh-theme-transition"
      style={{
        borderColor: 'var(--hh-border)',
        boxShadow: 'var(--hh-card-shadow)',
      }}
    >
      {/* Full-Bleed Local Verified Visual Stage */}
      <img
        key={activeImageUrl}
        src={activeImageUrl}
        alt={`${activeTitle} photorealistic cinema preview`}
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover object-center opacity-90 transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/card:scale-[1.06]"
      />

      {/* Contrast Scrim */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(10,10,10,0.45) 0%, rgba(10,10,10,0.12) 45%, rgba(10,10,10,0.92) 100%)',
        }}
      />

      {/* 60FPS Atmospheric Lighting Overlay */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full z-10"
      />

      {/* TOP COMPACT BADGE */}
      <div className="relative z-20 p-5 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-black/70 backdrop-blur-md border border-white/15 font-space-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: activeSection?.accent || '#e11d48' }}
          />
          <span>{countBadge}</span>
        </span>
      </div>

      {/* RESTING MINIMAL FOOTER: BOLD TITLE ONLY */}
      <div
        className={`absolute bottom-0 left-0 right-0 z-20 p-6 transition-all duration-300 ease-out ${
          isExpanded
            ? 'opacity-0 translate-y-4 pointer-events-none'
            : 'group-hover/card:opacity-0 group-hover/card:translate-y-4'
        }`}
      >
        <h3 className="font-bebas text-3xl sm:text-4xl tracking-wide text-white leading-none">
          {categoryLabel}
        </h3>
      </div>

      {/* HOVER (DESKTOP) / TAP (MOBILE) INTERACTIVE PORTAL & DESCRIPTION DRAWER */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute inset-x-3 bottom-3 z-30 rounded-2xl p-4 sm:p-5 backdrop-blur-2xl border border-white/20 bg-black/88 text-white transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] space-y-3 ${
          isExpanded
            ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
            : 'opacity-0 translate-y-5 scale-95 pointer-events-none group-hover/card:opacity-100 group-hover/card:translate-y-0 group-hover/card:scale-100 group-hover/card:pointer-events-auto'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-bebas text-2xl tracking-wide text-white leading-none truncate">
            {activeTitle}
          </h3>
          <span className="font-space-mono text-[10px] font-bold text-[#10b981] shrink-0">
            {basePreset.hudTag}
          </span>
        </div>

        <p className="text-xs text-zinc-200 leading-snug line-clamp-2 font-medium">
          {activeDesc}
        </p>

        <div className="max-h-[145px] overflow-y-auto pr-1 divide-y divide-white/10">
          {groupSections.map((sec) => {
            const localized = t.sections[sec.id];
            const title = localized?.title || sec.title;
            const isActiveRow = sec.id === activeSection?.id;

            return (
              <div
                key={sec.id}
                onMouseEnter={() => {
                  setActivePortalId(sec.id);
                  onSetCursorLabel(`${title} ↗`);
                }}
                onFocus={() => setActivePortalId(sec.id)}
                className="py-1.5 flex items-center justify-between gap-2"
              >
                <a
                  href={`#${sec.id}`}
                  onClick={(e) => onJumpToSection(e, sec.id)}
                  className="flex items-center gap-2 min-w-0 hover:text-white transition-colors"
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: isActiveRow ? '#10b981' : sec.accent }}
                  />
                  <span className="text-xs font-extrabold tracking-tight truncate text-white">
                    {title}
                  </span>
                </a>

                <a
                  href={sec.dest}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Visit ${title} at ${sec.url}`}
                  className="font-space-mono text-[10px] inline-flex items-center gap-1 shrink-0 text-zinc-300 hover:text-white hover:underline"
                >
                  <span className="truncate max-w-[130px]">{sec.url}</span>
                  <ArrowUpRight className="w-3 h-3 shrink-0" style={{ color: '#e11d48' }} />
                </a>
              </div>
            );
          })}
        </div>
      </div>
    </article>
  );
}
// END OF FILE: src/components/DynamicPortalCard.tsx
