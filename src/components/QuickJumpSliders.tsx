import React, { useState, useEffect, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Layers,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { ActiveTab, EasingType, SectionItem } from '../types';
import { EASING_OPTIONS } from '../data/initialData';
import {
  RAWX_DROP_ORDER,
  getMergedDropMetadata,
  getSlidesForDropKey,
} from '../data/rawxDrops';
import { getStoredSlidersData } from '../data/sliderDefaults';
import { trackEvent } from '../services/analytics';
import rawxEditorialImg from '../assets/images/rawxos_editorial_hero_1788023645113.jpg';
import rawxSteelMacroImg from '../assets/images/cinema_rawx_steel_macro_1795743038948.jpg';
import b2bLeatherImg from '../assets/images/arutemika_b2b_leather_1788023629277.jpg';
import d2cVaultImg from '../assets/images/d2c_shop_vault_1788023609155.jpg';
import handFilmPoster from '../assets/images/hand_film_cinematic_poster_1788025510409.jpg';

const RAWX_FALLBACK_IMAGES: readonly string[] = [
  rawxEditorialImg,
  rawxSteelMacroImg,
  b2bLeatherImg,
  d2cVaultImg,
  handFilmPoster,
];

export interface QuickJumpSlidersProps {
  isOpen: boolean;
  sections: SectionItem[];
  currentSectionIndex: number;
  onSelectSection: (index: number) => void;
  speed: number;
  setSpeed: (speed: number) => void;
  easing: EasingType;
  setEasing: (easing: EasingType) => void;
  setActiveTab: (tab: ActiveTab) => void;
  onOpenSpeedConsole: () => void;
  onClose: () => void;
}

export default function QuickJumpSliders({
  isOpen,
  sections,
  currentSectionIndex,
  onSelectSection,
  speed,
  setSpeed,
  easing,
  setEasing,
  setActiveTab,
  onOpenSpeedConsole,
  onClose,
}: QuickJumpSlidersProps) {
  // Slider 3 (RAWx Special Slider) local state inside Quick Jump
  const [rawxIndex, setRawxIndex] = useState<number>(0);
  const [isRawxAutoplay, setIsRawxAutoplay] = useState<boolean>(false);
  const [failedThumbKeys, setFailedThumbKeys] = useState<Record<string, boolean>>({});

  const slidersData = useMemo(() => getStoredSlidersData(), []);
  const mergedDrops = useMemo(() => getMergedDropMetadata(slidersData), [slidersData]);

  const totalSections = Math.max(1, sections.length);
  const safeSectionIndex = ((currentSectionIndex % totalSections) + totalSections) % totalSections;
  const activeSection = sections[safeSectionIndex] || sections[0];

  const totalDrops = RAWX_DROP_ORDER.length;
  const safeRawxIndex = ((rawxIndex % totalDrops) + totalDrops) % totalDrops;
  const activeDropKey = RAWX_DROP_ORDER[safeRawxIndex];
  const activeDropMeta = mergedDrops[activeDropKey];

  const activeDropSlides = useMemo(
    () => getSlidesForDropKey(slidersData, activeDropKey),
    [slidersData, activeDropKey]
  );

  const primarySlideUrl = activeDropSlides[0]?.url;
  const fallbackImg = RAWX_FALLBACK_IMAGES[safeRawxIndex % RAWX_FALLBACK_IMAGES.length] || rawxEditorialImg;
  const resolvedThumbUrl =
    !primarySlideUrl || failedThumbKeys[activeDropKey] ? fallbackImg : primarySlideUrl;

  // Cleanly stop RAWx autoplay when Quick Jump closes
  useEffect(() => {
    if (!isOpen) {
      setIsRawxAutoplay(false);
    }
  }, [isOpen]);

  // Autoplay interval for moved RAWx Special Slider inside Quick Jump
  useEffect(() => {
    if (!isOpen || !isRawxAutoplay) return;
    const delayMs = Math.max(1100, speed * 320);
    const timer = window.setInterval(() => {
      setRawxIndex((prev) => (prev + 1) % totalDrops);
    }, delayMs);
    return () => window.clearInterval(timer);
  }, [isOpen, isRawxAutoplay, speed, totalDrops]);

  const handlePrevRawx = () => {
    const nextIdx = (rawxIndex - 1 + totalDrops) % totalDrops;
    setRawxIndex(nextIdx);
    trackEvent('RAWX_INSPECT_DROP', {
      source: 'quickjump_slider',
      direction: 'prev',
      dropId: RAWX_DROP_ORDER[nextIdx],
    });
  };

  const handleNextRawx = () => {
    const nextIdx = (rawxIndex + 1) % totalDrops;
    setRawxIndex(nextIdx);
    trackEvent('RAWX_INSPECT_DROP', {
      source: 'quickjump_slider',
      direction: 'next',
      dropId: RAWX_DROP_ORDER[nextIdx],
    });
  };

  const handleOpenRawxDropInLab = () => {
    trackEvent('RAWX_INSPECT_DROP', {
      source: 'quickjump_open_lab',
      dropId: activeDropMeta.dropId,
    });
    if (typeof window !== 'undefined') {
      const targetHash = `#rawx-${activeDropMeta.dropId}`;
      window.location.hash = targetHash;
    }
    setActiveTab('rawx-showcase');
    onClose();
  };

  const handleStageChange = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(totalSections - 1, nextIdx));
    onSelectSection(clamped);
  };

  return (
    <div
      data-quickjump-sliders="true"
      onClick={(e) => e.stopPropagation()}
      className="px-3 sm:px-4 py-3 border-b space-y-2.5 max-h-[48vh] overflow-y-auto sm:max-h-none sm:overflow-visible"
      style={{
        borderColor: 'var(--hh-border)',
        backgroundColor: 'var(--hh-bg)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="text-[10px] font-bold uppercase tracking-[0.18em] flex items-center gap-1.5"
          style={{ color: 'var(--hh-muted)' }}
        >
          <SlidersHorizontal className="w-3 h-3" style={{ color: 'var(--hh-accent)' }} />
          <span>Quick Jump Sliders (3 Active)</span>
        </span>
        <span className="text-[9.5px] uppercase tracking-wider opacity-75" style={{ color: 'var(--hh-muted)' }}>
          Stage · Speed · RAWx
        </span>
      </div>

      {/* Existing 2 Sliders Row: 01 Stage Scrubber + 02 Transition Speed */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {/* SLIDER 1: 24-Portal Ecosystem Stage Slider */}
        <div
          className="rounded-xl border p-2.5 space-y-2"
          style={{
            backgroundColor: 'var(--hh-surface)',
            borderColor: 'var(--hh-border)',
          }}
        >
          <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-wider">
            <label
              htmlFor="qj-slider-stage"
              className="flex items-center gap-1.5 font-bold cursor-pointer"
              style={{ color: 'var(--hh-text)' }}
            >
              <Layers className="w-3 h-3 text-emerald-400" />
              <span>01 · Stage Portal</span>
            </label>
            <span className="tabular-nums font-bold text-emerald-400">
              {String(safeSectionIndex + 1).padStart(2, '0')} / {String(totalSections).padStart(2, '0')}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              id="qj-stage-prev"
              aria-label="Previous Stage Portal"
              onClick={() => handleStageChange((safeSectionIndex - 1 + totalSections) % totalSections)}
              className="w-6 h-6 rounded border flex items-center justify-center cursor-pointer hover:opacity-85 shrink-0"
              style={{
                backgroundColor: 'var(--hh-bg)',
                borderColor: 'var(--hh-border)',
                color: 'var(--hh-text)',
              }}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <input
              id="qj-slider-stage"
              type="range"
              min={0}
              max={Math.max(0, totalSections - 1)}
              step={1}
              value={safeSectionIndex}
              onChange={(e) => handleStageChange(Number(e.target.value))}
              aria-label="Scrub 24 Ecosystem Stage Portals"
              className="w-full h-1.5 rounded cursor-pointer"
              style={{ accentColor: activeSection?.accent || 'var(--hh-accent)' }}
            />

            <button
              type="button"
              id="qj-stage-next"
              aria-label="Next Stage Portal"
              onClick={() => handleStageChange((safeSectionIndex + 1) % totalSections)}
              className="w-6 h-6 rounded border flex items-center justify-center cursor-pointer hover:opacity-85 shrink-0"
              style={{
                backgroundColor: 'var(--hh-bg)',
                borderColor: 'var(--hh-border)',
                color: 'var(--hh-text)',
              }}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 text-[10px]">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: activeSection?.accent || '#10b981' }}
              />
              <span className="font-semibold truncate" style={{ color: 'var(--hh-text)' }}>
                {activeSection?.title || 'PORTAL'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                onSelectSection(safeSectionIndex);
                setActiveTab('ecosystem');
                onClose();
              }}
              className="px-2 py-0.5 rounded border text-[9.5px] font-bold uppercase tracking-wider cursor-pointer shrink-0 hover:opacity-90"
              style={{
                backgroundColor: 'var(--hh-surface-2)',
                borderColor: 'var(--hh-border)',
                color: 'var(--hh-accent)',
              }}
            >
              Open →
            </button>
          </div>
        </div>

        {/* SLIDER 2: Motion Speed & Easing Slider */}
        <div
          className="rounded-xl border p-2.5 space-y-2"
          style={{
            backgroundColor: 'var(--hh-surface)',
            borderColor: 'var(--hh-border)',
          }}
        >
          <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-wider">
            <label
              htmlFor="qj-slider-speed"
              className="flex items-center gap-1.5 font-bold cursor-pointer"
              style={{ color: 'var(--hh-text)' }}
            >
              <SlidersHorizontal className="w-3 h-3" style={{ color: 'var(--hh-accent)' }} />
              <span>02 · Transition Speed</span>
            </label>
            <span className="tabular-nums font-bold" style={{ color: 'var(--hh-accent)' }}>
              {(speed / 10).toFixed(1)}s
            </span>
          </div>

          <div className="flex items-center gap-2">
            <input
              id="qj-slider-speed"
              type="range"
              min={1}
              max={20}
              step={1}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              aria-label="Adjust Global Transition Speed"
              className="w-full h-1.5 rounded cursor-pointer"
              style={{ accentColor: 'var(--hh-accent)' }}
            />
          </div>

          <div className="flex items-center justify-between gap-1.5 text-[9.5px]">
            <div className="flex items-center gap-1 flex-wrap">
              {EASING_OPTIONS.map((opt) => {
                const isSelected = easing === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.label}
                    onClick={() => setEasing(opt.id)}
                    className="px-1.5 py-0.5 rounded border uppercase tracking-wider cursor-pointer transition-colors"
                    style={{
                      backgroundColor: isSelected ? 'var(--hh-accent)' : 'var(--hh-bg)',
                      borderColor: isSelected ? 'var(--hh-accent)' : 'var(--hh-border)',
                      color: isSelected ? 'var(--hh-accent-ink)' : 'var(--hh-muted)',
                      fontWeight: isSelected ? 700 : 500,
                    }}
                  >
                    {opt.id.toUpperCase()}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                onOpenSpeedConsole();
                onClose();
              }}
              className="px-2 py-0.5 rounded border uppercase tracking-wider cursor-pointer shrink-0 hover:opacity-90"
              style={{
                backgroundColor: 'var(--hh-surface-2)',
                borderColor: 'var(--hh-border)',
                color: 'var(--hh-text)',
              }}
            >
              Dock
            </button>
          </div>
        </div>
      </div>

      {/* SLIDER 3: Moved RAWx Special Slider (19-Drop Interactive Engine) */}
      <div
        className="rounded-xl border p-2.5 space-y-2"
        style={{
          backgroundColor: 'var(--hh-surface)',
          borderColor: 'rgba(245, 158, 11, 0.35)',
        }}
      >
        <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-wider">
          <label
            htmlFor="qj-slider-rawx"
            className="flex items-center gap-1.5 font-bold cursor-pointer"
            style={{ color: 'var(--hh-text)' }}
          >
            <Sparkles className="w-3 h-3 text-amber-400" />
            <span>
              03 · <span className="normal-case">RAWx</span> Special Slider
            </span>
          </label>

          <div className="flex items-center gap-2">
            <span className="tabular-nums font-bold text-amber-400">
              {activeDropMeta.dropCode} · {String(safeRawxIndex + 1).padStart(2, '0')}/{totalDrops}
            </span>
            <button
              type="button"
              id="qj-rawx-autoplay"
              onClick={() => setIsRawxAutoplay((prev) => !prev)}
              aria-label={isRawxAutoplay ? 'Pause RAWx Slider' : 'Autoplay RAWx Slider'}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[9px] font-bold uppercase cursor-pointer"
              style={{
                backgroundColor: isRawxAutoplay ? 'rgba(16, 185, 129, 0.16)' : 'var(--hh-bg)',
                borderColor: isRawxAutoplay ? '#10b981' : 'var(--hh-border)',
                color: isRawxAutoplay ? '#10b981' : 'var(--hh-muted)',
              }}
            >
              {isRawxAutoplay ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
              <span>{isRawxAutoplay ? 'Auto' : 'Play'}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            id="qj-rawx-prev"
            aria-label="Previous RAWx Drop"
            onClick={handlePrevRawx}
            className="w-6 h-6 rounded border flex items-center justify-center cursor-pointer hover:opacity-85 shrink-0"
            style={{
              backgroundColor: 'var(--hh-bg)',
              borderColor: 'var(--hh-border)',
              color: 'var(--hh-text)',
            }}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <input
            id="qj-slider-rawx"
            type="range"
            min={0}
            max={Math.max(0, totalDrops - 1)}
            step={1}
            value={safeRawxIndex}
            onChange={(e) => setRawxIndex(Number(e.target.value))}
            aria-label="Scrub RAWx 19-Drop Special Slider"
            className="w-full h-1.5 rounded cursor-pointer"
            style={{ accentColor: '#f59e0b' }}
          />

          <button
            type="button"
            id="qj-rawx-next"
            aria-label="Next RAWx Drop"
            onClick={handleNextRawx}
            className="w-6 h-6 rounded border flex items-center justify-center cursor-pointer hover:opacity-85 shrink-0"
            style={{
              backgroundColor: 'var(--hh-bg)',
              borderColor: 'var(--hh-border)',
              color: 'var(--hh-text)',
            }}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1 border-t"
          style={{ borderColor: 'var(--hh-border)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={resolvedThumbUrl}
              alt={activeDropMeta.title}
              referrerPolicy="no-referrer"
              onError={() =>
                setFailedThumbKeys((prev) =>
                  prev[activeDropKey] ? prev : { ...prev, [activeDropKey]: true }
                )
              }
              className="w-11 h-8 rounded object-cover border shrink-0 bg-black"
              style={{ borderColor: 'var(--hh-border)' }}
            />
            <div className="min-w-0">
              <div className="text-[11px] font-bold truncate" style={{ color: 'var(--hh-text)' }}>
                {activeDropMeta.title}
              </div>
              <div className="text-[9.5px] truncate" style={{ color: 'var(--hh-muted)' }}>
                {activeDropMeta.materialSpec} · {activeDropMeta.priceDisplay}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleOpenRawxDropInLab}
              className="px-2.5 py-1 rounded border text-[9.5px] font-bold uppercase tracking-wider cursor-pointer hover:opacity-90"
              style={{
                backgroundColor: '#f59e0b',
                borderColor: '#f59e0b',
                color: '#09090b',
              }}
            >
              Open Drop
            </button>
            <a
              href="https://rawx.handsandhead.com"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                trackEvent('MASTER_NAVIGATION', {
                  source: 'quickjump_rawx_external',
                  dropId: activeDropMeta.dropId,
                  href: 'https://rawx.handsandhead.com',
                })
              }
              className="inline-flex items-center gap-1 px-2 py-1 rounded border text-[9.5px] font-bold uppercase tracking-wider hover:opacity-90"
              style={{
                backgroundColor: 'var(--hh-bg)',
                borderColor: 'var(--hh-border)',
                color: 'var(--hh-text)',
              }}
            >
              <span>RAWx</span>
              <ExternalLink className="w-2.5 h-2.5 text-amber-400" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
