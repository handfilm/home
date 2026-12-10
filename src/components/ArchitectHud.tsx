import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Activity,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Layers,
  Radio,
  RefreshCw,
  Search,
  Shield,
  SlidersHorizontal,
  Terminal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { SectionItem } from '../types';

export type ArchitectAtmosphereMode = 'standard' | 'overdrive' | 'noir';

export interface ArchitectHudProps {
  isOpen: boolean;
  onClose: () => void;
  sections: SectionItem[];
  sessionStartMs: number;
  atmosphere: ArchitectAtmosphereMode;
  onChangeAtmosphere: (mode: ArchitectAtmosphereMode) => void;
  onOpenQuickJump: () => void;
  onJumpToSection: (sectionId: string) => void;
}

interface FederatedNode {
  id: string;
  name: string;
  domain: string;
  url: string;
  division: string;
  accent: string;
}

type NodeStatus = 'ONLINE' | 'STANDBY';

interface HudCommandEntry {
  id: string;
  label: string;
  detail: string;
  group: 'PORTAL' | 'COMMAND' | 'ATMOSPHERE' | 'ECOSYSTEM';
  keywords: string[];
  badge: string;
  copyUrl?: string;
  externalUrl?: string;
  onExecute: () => void;
}

const FEDERATED_NODES: readonly FederatedNode[] = [
  {
    id: 'core',
    name: 'HANDS & HEAD Core',
    domain: 'handsandhead.com',
    url: 'https://handsandhead.com',
    division: 'Command Hub',
    accent: '#e11d48',
  },
  {
    id: 'handfilm',
    name: 'HANDFILM Studio',
    domain: 'storyboard.handsandhead.com',
    url: 'https://storyboard.handsandhead.com',
    division: 'AI Cinema',
    accent: '#06b6d4',
  },
  {
    id: 'rawx',
    name: 'RAWx Apparel',
    domain: 'rawx.handsandhead.com',
    url: 'https://rawx.handsandhead.com',
    division: 'Direct Drop',
    accent: '#f59e0b',
  },
  {
    id: 'b2b',
    name: 'B2B Trade Portal',
    domain: 'b2b.handsandhead.com',
    url: 'https://b2b.handsandhead.com',
    division: 'Export Wings',
    accent: '#e11d48',
  },
  {
    id: 'arutemika',
    name: 'Arutemika Leather',
    domain: 'arutemika.com',
    url: 'https://arutemika.com',
    division: 'Export Partner',
    accent: '#d97706',
  },
  {
    id: 'admin',
    name: 'NexOS Admin',
    domain: 'admin.handsandhead.com',
    url: 'https://admin.handsandhead.com',
    division: 'Mesh Control',
    accent: '#10b981',
  },
  {
    id: 'bloom',
    name: 'BLOOM EdTech',
    domain: 'hiya.handsandhead.com',
    url: 'https://hiya.handsandhead.com',
    division: 'Learning OS',
    accent: '#10b981',
  },
];

const SFX_MUTE_STORAGE_KEY = 'hh_architect_sfx_muted';

class ArchitectAudioSynth {
  private ctx: AudioContext | null = null;

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          // Ignore autoplay restriction silently
        });
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  public playUnlock(muted: boolean) {
    if (muted) return;
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const master = ctx.createGain();
      master.gain.setValueAtTime(0.001, now);
      master.gain.exponentialRampToValueAtTime(0.04, now + 0.04);
      master.gain.exponentialRampToValueAtTime(0.0008, now + 0.42);
      master.connect(ctx.destination);

      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(92, now);
      subOsc.frequency.exponentialRampToValueAtTime(138, now + 0.24);
      subOsc.connect(master);

      const overtone = ctx.createOscillator();
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(368, now + 0.04);
      overtone.frequency.exponentialRampToValueAtTime(552, now + 0.18);
      const overGain = ctx.createGain();
      overGain.gain.setValueAtTime(0.28, now);
      overtone.connect(overGain);
      overGain.connect(master);

      subOsc.start(now);
      overtone.start(now + 0.04);
      subOsc.stop(now + 0.45);
      overtone.stop(now + 0.35);
    } catch {
      // Zero console errors on restricted audio contexts
    }
  }

  public playTick(muted: boolean, pitchHz = 210) {
    if (muted) return;
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.02, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.055);
      gain.connect(ctx.destination);

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(pitchHz, now);
      osc.frequency.exponentialRampToValueAtTime(pitchHz * 0.72, now + 0.05);
      osc.connect(gain);

      osc.start(now);
      osc.stop(now + 0.06);
    } catch {
      // Ignore silently
    }
  }

  public dispose() {
    if (this.ctx) {
      try {
        void this.ctx.close().catch(() => {
          // Ignore close error
        });
      } catch {
        // Ignore
      }
      this.ctx = null;
    }
  }
}

function formatUptime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function ArchitectHud({
  isOpen,
  onClose,
  sections,
  sessionStartMs,
  atmosphere,
  onChangeAtmosphere,
  onOpenQuickJump,
  onJumpToSection,
}: ArchitectHudProps) {
  const synthRef = useRef<ArchitectAudioSynth | null>(null);
  const cmdInputRef = useRef<HTMLInputElement | null>(null);
  const hoverCooldownRef = useRef<number>(0);

  const [isMuted, setIsMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SFX_MUTE_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const isMutedRef = useRef<boolean>(isMuted);
  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  const [commandQuery, setCommandQuery] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isNoteOpen, setIsNoteOpen] = useState<boolean>(false);
  const [bootPhase, setBootPhase] = useState<'booting' | 'ready'>('booting');

  // Module B: Live Mesh Telemetry State
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));
  const [fps, setFps] = useState<number>(60);
  const [uptimeMs, setUptimeMs] = useState<number>(() => Date.now() - sessionStartMs);

  // Module A: Lightweight non-blocking reachability state
  const [isCheckingNodes, setIsCheckingNodes] = useState<boolean>(false);
  const [lastPingMs, setLastPingMs] = useState<number | null>(null);
  const [nodeStatuses, setNodeStatuses] = useState<Record<string, NodeStatus>>(() => {
    const initialOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const init: Record<string, NodeStatus> = {};
    FEDERATED_NODES.forEach((n) => {
      init[n.id] = initialOnline ? 'ONLINE' : 'STANDBY';
    });
    return init;
  });

  if (!synthRef.current) {
    synthRef.current = new ArchitectAudioSynth();
  }

  useEffect(() => {
    return () => {
      synthRef.current?.dispose();
    };
  }, []);

  const playHoverTick = useCallback(() => {
    const now = performance.now();
    if (now - hoverCooldownRef.current < 90) return;
    hoverCooldownRef.current = now;
    synthRef.current?.playTick(isMuted, 195);
  }, [isMuted]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SFX_MUTE_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage restrictions
      }
      if (!next) {
        synthRef.current?.playTick(false, 260);
      }
      return next;
    });
  }, []);

  // Lightweight reachability probe using same-origin HEAD + navigator.onLine (zero cross-origin console noise)
  const runReachabilityProbe = useCallback(async () => {
    setIsCheckingNodes(true);
    const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
    let measuredRtt: number | null = null;
    let sameOriginReachable = online;

    if (online && typeof window !== 'undefined' && typeof fetch === 'function') {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 2400);
      const t0 = performance.now();
      try {
        const res = await fetch(`${window.location.origin}/`, {
          method: 'HEAD',
          cache: 'no-store',
          signal: controller.signal,
        });
        measuredRtt = Math.max(1, Math.round(performance.now() - t0));
        sameOriginReachable = res.ok || res.status < 500;
      } catch {
        sameOriginReachable = typeof navigator !== 'undefined' ? navigator.onLine : false;
      } finally {
        window.clearTimeout(timeoutId);
      }
    }

    const nextMap: Record<string, NodeStatus> = {};
    FEDERATED_NODES.forEach((node) => {
      nextMap[node.id] = online && sameOriginReachable ? 'ONLINE' : 'STANDBY';
    });

    setNodeStatuses(nextMap);
    setLastPingMs(measuredRtt);
    setIsCheckingNodes(false);
  }, []);

  // Boot readout, unlock synth chime, initial probe, and focus hygiene
  useEffect(() => {
    if (!isOpen) return;

    setCommandQuery('');
    setBootPhase('booting');
    synthRef.current?.playUnlock(isMutedRef.current);
    void runReachabilityProbe();

    const bootTimer = window.setTimeout(() => {
      setBootPhase('ready');
    }, 520);

    return () => {
      window.clearTimeout(bootTimer);
    };
  }, [isOpen, runReachabilityProbe]);

  // Listen to online/offline events while HUD is open
  useEffect(() => {
    if (!isOpen) return;
    const handleNetworkChange = () => {
      void runReachabilityProbe();
    };
    window.addEventListener('online', handleNetworkChange);
    window.addEventListener('offline', handleNetworkChange);
    return () => {
      window.removeEventListener('online', handleNetworkChange);
      window.removeEventListener('offline', handleNetworkChange);
    };
  }, [isOpen, runReachabilityProbe]);

  // Real-time Viewport, FPS, and Uptime Telemetry while HUD is open
  useEffect(() => {
    if (!isOpen) return;

    const handleResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    handleResize();
    window.addEventListener('resize', handleResize);

    setUptimeMs(Date.now() - sessionStartMs);
    const uptimeTimer = window.setInterval(() => {
      setUptimeMs(Date.now() - sessionStartMs);
    }, 1000);

    let rafId = 0;
    let frames = 0;
    let lastSample = performance.now();

    const measureFps = (now: number) => {
      frames += 1;
      const elapsed = now - lastSample;
      if (elapsed >= 500) {
        const currentFps = Math.min(240, Math.max(1, Math.round((frames * 1000) / elapsed)));
        setFps(currentFps);
        frames = 0;
        lastSample = now;
      }
      rafId = window.requestAnimationFrame(measureFps);
    };
    rafId = window.requestAnimationFrame(measureFps);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.clearInterval(uptimeTimer);
      window.cancelAnimationFrame(rafId);
    };
  }, [isOpen, sessionStartMs]);

  // Keyboard shortcuts inside HUD: Escape to close, '/' to focus Quick Command filter
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        synthRef.current?.playTick(isMuted, 140);
        onClose();
        return;
      }

      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
        if (activeTag !== 'INPUT' && activeTag !== 'TEXTAREA') {
          e.preventDefault();
          e.stopPropagation();
          cmdInputRef.current?.focus();
          synthRef.current?.playTick(isMuted, 240);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, isMuted, onClose]);

  const handleCopyUrl = useCallback(
    async (id: string, url: string) => {
      synthRef.current?.playTick(isMuted, 260);
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(url);
        }
      } catch {
        // Clipboard permission denied — non-fatal
      }
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 1800);
    },
    [isMuted]
  );

  // Module C: Command Palette Entries
  const commandEntries: HudCommandEntry[] = useMemo(() => {
    const items: HudCommandEntry[] = [];

    FEDERATED_NODES.forEach((node) => {
      items.push({
        id: `node-${node.id}`,
        label: node.name,
        detail: node.url,
        group: 'PORTAL',
        badge: nodeStatuses[node.id] || 'ONLINE',
        copyUrl: node.url,
        externalUrl: node.url,
        keywords: [node.id, node.name.toLowerCase(), node.domain.toLowerCase(), node.division.toLowerCase()],
        onExecute: () => {
          synthRef.current?.playTick(isMuted, 240);
        },
      });
    });

    items.push({
      id: 'cmd-quick-jump',
      label: 'Launch Quick Jump Sliders (⌘K)',
      detail: 'Open 3-slider Stage, Speed & RAWx Special command palette',
      group: 'COMMAND',
      badge: '⌘K',
      keywords: ['quick jump', 'slider', 'rawx', 'speed', 'stage', 'command'],
      onExecute: () => {
        synthRef.current?.playTick(isMuted, 240);
        onClose();
        onOpenQuickJump();
      },
    });

    items.push({
      id: 'cmd-toggle-sfx',
      label: isMuted ? 'Enable HUD Synthesized Audio' : 'Mute HUD Synthesized Audio',
      detail: 'Web Audio API zero-asset tactile click & boot hum',
      group: 'COMMAND',
      badge: isMuted ? 'MUTED' : 'ACTIVE',
      keywords: ['audio', 'sound', 'mute', 'unmute', 'sfx', 'synth'],
      onExecute: () => toggleMute(),
    });

    const atmoOptions: Array<{ id: ArchitectAtmosphereMode; title: string; desc: string }> = [
      { id: 'standard', title: 'Atmosphere: STANDARD', desc: 'Balanced architectural grid and subtle dual ambient glow' },
      { id: 'overdrive', title: 'Atmosphere: OVERDRIVE GRID', desc: 'High-intensity grid matrix & accelerated kinetic telemetry' },
      { id: 'noir', title: 'Atmosphere: CINEMA NOIR', desc: 'Low-chroma deep obsidian nocturnal canvas treatment' },
    ];

    atmoOptions.forEach((opt) => {
      items.push({
        id: `atmo-${opt.id}`,
        label: opt.title,
        detail: opt.desc,
        group: 'ATMOSPHERE',
        badge: atmosphere === opt.id ? 'ACTIVE' : 'SET',
        keywords: ['atmosphere', 'fx', 'grid', 'noir', 'overdrive', 'standard', opt.id],
        onExecute: () => {
          synthRef.current?.playTick(isMuted, 225);
          onChangeAtmosphere(opt.id);
        },
      });
    });

    sections.forEach((sec) => {
      items.push({
        id: `sec-${sec.id}`,
        label: `Portal: ${sec.title}`,
        detail: `${sec.url} — ${sec.sub}`,
        group: 'ECOSYSTEM',
        badge: 'STAGE',
        copyUrl: sec.dest,
        keywords: [sec.id.toLowerCase(), sec.title.toLowerCase(), sec.url.toLowerCase(), sec.category.toLowerCase()],
        onExecute: () => {
          synthRef.current?.playTick(isMuted, 240);
          onClose();
          onJumpToSection(sec.id);
        },
      });
    });

    return items;
  }, [
    nodeStatuses,
    isMuted,
    atmosphere,
    sections,
    onClose,
    onOpenQuickJump,
    toggleMute,
    onChangeAtmosphere,
    onJumpToSection,
  ]);

  const filteredCommands = useMemo(() => {
    const q = commandQuery.toLowerCase().trim();
    if (!q) return commandEntries.slice(0, 12);
    return commandEntries
      .filter(
        (cmd) =>
          cmd.label.toLowerCase().includes(q) ||
          cmd.detail.toLowerCase().includes(q) ||
          cmd.keywords.some((k) => k.includes(q))
      )
      .slice(0, 14);
  }, [commandEntries, commandQuery]);

  if (!isOpen) return null;

  return (
    <div
      id="hh-architect-hud"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hh-architect-title"
      onClick={() => {
        synthRef.current?.playTick(isMuted, 140);
        onClose();
      }}
      className="hh-architect-overlay fixed inset-0 z-[140] backdrop-blur-xl overflow-y-auto px-3 sm:px-6 py-4 sm:py-6 font-mono text-[#f4f4f5]"
      style={{
        backgroundColor: 'rgba(8, 10, 14, 0.92)',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="hh-architect-shell relative w-full max-w-7xl mx-auto rounded-2xl border border-white/12 overflow-hidden shadow-2xl"
        style={{
          backgroundColor: 'rgba(10, 12, 17, 0.88)',
          boxShadow: '0 32px 90px rgba(0, 0, 0, 0.85), inset 0 1px 0 rgba(255, 255, 255, 0.06)',
        }}
      >
        {/* Subtle Architectural Grid Accent inside HUD */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255, 255, 255, 0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 255, 255, 0.04) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />

        {/* ════════════════════════════════════════════════════════════════
            TOP HUD BAR + BOOT SEQUENCE READOUT
        ════════════════════════════════════════════════════════════════ */}
        <header className="relative z-10 px-4 sm:px-6 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 bg-black/40">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[10px] tracking-[0.2em] uppercase text-[#f59e0b]">
              <Terminal className="w-3.5 h-3.5 text-[#e11d48] shrink-0" />
              <span className="truncate">
                HANDS &amp; HEAD // CORE OS v2.6 — ARCHITECT LINK ESTABLISHED
              </span>
            </div>
            <h2
              id="hh-architect-title"
              className="mt-1 text-sm sm:text-base font-extrabold tracking-wide text-white flex items-center gap-2"
            >
              <span>Ghost Command HUD</span>
              <span className="text-[11px] font-normal text-zinc-400">
                {bootPhase === 'booting' ? '· Syncing Telemetry' : '· Ready'}
              </span>
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              id="hh-architect-mute-btn"
              type="button"
              onClick={toggleMute}
              onMouseEnter={playHoverTick}
              aria-label={isMuted ? 'Unmute HUD Audio' : 'Mute HUD Audio'}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/12 bg-white/[0.03] hover:bg-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-zinc-200 cursor-pointer transition-colors min-h-[40px]"
            >
              {isMuted ? (
                <VolumeX className="w-3.5 h-3.5 text-zinc-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-[#10b981]" />
              )}
              <span className="hidden sm:inline">{isMuted ? 'Audio Off' : 'Audio On'}</span>
            </button>

            <button
              id="hh-architect-close-btn"
              type="button"
              onClick={() => {
                synthRef.current?.playTick(isMuted, 140);
                onClose();
              }}
              onMouseEnter={playHoverTick}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#e11d48]/45 bg-[#e11d48]/15 hover:bg-[#e11d48]/25 text-[11px] font-bold tracking-wider text-white cursor-pointer transition-colors min-h-[40px] whitespace-nowrap"
            >
              <span>[ESC // CLOSE]</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* ════════════════════════════════════════════════════════════════
            MAIN HUD BODY (4 MODULES)
        ════════════════════════════════════════════════════════════════ */}
        <div className="relative z-10 p-4 sm:p-6 space-y-5">
          {/* --------------------------------------------------------------
              MODULE B: LIVE MESH TELEMETRY & AMBIENT FX SWITCHER
          -------------------------------------------------------------- */}
          <section
            aria-label="Live Mesh Telemetry and Ambient FX Switcher"
            className="hh-architect-stagger-1 rounded-xl border border-white/10 bg-white/[0.025] p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-5 flex-1 min-w-0">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-widest text-zinc-400">Viewport</div>
                <div className="text-xs sm:text-sm font-bold text-white tabular-nums mt-0.5 truncate">
                  {viewport.w} × {viewport.h}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-widest text-zinc-400">Frame Rate</div>
                <div className="text-xs sm:text-sm font-bold text-[#10b981] tabular-nums mt-0.5">
                  {fps} FPS
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-widest text-zinc-400">Session Uptime</div>
                <div className="text-xs sm:text-sm font-bold text-[#f59e0b] tabular-nums mt-0.5">
                  {formatUptime(uptimeMs)}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-widest text-zinc-400">Active Portals</div>
                <div className="text-xs sm:text-sm font-bold text-white tabular-nums mt-0.5">
                  {sections.length} ACTIVE
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-3 lg:pt-0 border-t lg:border-t-0 lg:border-l border-white/10 lg:pl-4">
              <span className="text-[10px] uppercase tracking-widest text-zinc-400 mr-1 flex items-center gap-1">
                <Activity className="w-3 h-3 text-[#e11d48]" />
                <span>Ambient FX</span>
              </span>
              {(
                [
                  { id: 'standard', label: 'STANDARD' },
                  { id: 'overdrive', label: 'OVERDRIVE GRID' },
                  { id: 'noir', label: 'CINEMA NOIR' },
                ] as const
              ).map((mode) => {
                const active = atmosphere === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      synthRef.current?.playTick(isMuted, 225);
                      onChangeAtmosphere(mode.id);
                    }}
                    onMouseEnter={playHoverTick}
                    className={`px-2.5 py-1.5 rounded-md border text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-colors whitespace-nowrap min-h-[36px] ${
                      active
                        ? 'border-[#e11d48] bg-[#e11d48] text-white'
                        : 'border-white/12 bg-black/30 text-zinc-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* --------------------------------------------------------------
              MODULE A: FEDERATED ECOSYSTEM MATRIX (7 PORTALS + LIVE PING)
          -------------------------------------------------------------- */}
          <section
            aria-label="Federated Ecosystem Matrix"
            className="hh-architect-stagger-2 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white">
                <Radio className="w-3.5 h-3.5 text-[#10b981]" />
                <span>Federated Ecosystem Matrix</span>
                <span className="text-[10px] font-normal text-zinc-400 tabular-nums">
                  {lastPingMs !== null ? `· Mesh Probe ${lastPingMs}ms` : '· 7 Core Nodes'}
                </span>
              </div>

              <button
                id="hh-architect-ping-btn"
                type="button"
                onClick={() => {
                  synthRef.current?.playTick(isMuted, 240);
                  void runReachabilityProbe();
                }}
                onMouseEnter={playHoverTick}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-white/12 bg-white/[0.03] hover:bg-white/[0.08] text-[10px] uppercase tracking-wider text-zinc-200 cursor-pointer transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${isCheckingNodes ? 'animate-spin text-[#f59e0b]' : 'text-[#10b981]'}`} />
                <span>{isCheckingNodes ? 'Probing' : 'Re-Probe'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {FEDERATED_NODES.map((node) => {
                const status = nodeStatuses[node.id] || 'ONLINE';
                const isOnline = status === 'ONLINE';
                const isCopied = copiedId === node.id;

                return (
                  <div
                    key={node.id}
                    onMouseEnter={playHoverTick}
                    className="group rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] hover:border-white/25 p-3 transition-all flex flex-col justify-between gap-2.5 min-w-0"
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{node.name}</div>
                        <div className="text-[10px] text-zinc-400 truncate mt-0.5">
                          {node.domain} · {node.division}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider shrink-0 ${
                          isOnline ? 'text-[#10b981]' : 'text-[#f59e0b]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`w-1.5 h-1.5 rounded-full ${
                            isOnline ? 'bg-[#10b981]' : 'bg-[#f59e0b]'
                          }`}
                        />
                        <span>{status}</span>
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/8">
                      <a
                        href={node.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => synthRef.current?.playTick(isMuted, 255)}
                        className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-zinc-100 hover:text-white transition-colors"
                        style={{ color: node.accent }}
                      >
                        <span>Launch</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>

                      <button
                        type="button"
                        onClick={() => void handleCopyUrl(node.id, node.url)}
                        aria-label={`Copy ${node.name} URL`}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-white/10 bg-black/40 hover:bg-white/10 text-[9.5px] text-zinc-300 cursor-pointer transition-colors"
                      >
                        {isCopied ? (
                          <>
                            <Check className="w-2.5 h-2.5 text-[#10b981]" />
                            <span className="text-[#10b981]">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-2.5 h-2.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Direct Quick Jump Sliders Trigger Tile to complete 8-slot balanced grid on desktop */}
              <button
                type="button"
                onClick={() => {
                  synthRef.current?.playTick(isMuted, 250);
                  onClose();
                  onOpenQuickJump();
                }}
                onMouseEnter={playHoverTick}
                className="rounded-xl border border-dashed border-[#f59e0b]/40 bg-[#f59e0b]/[0.06] hover:bg-[#f59e0b]/[0.12] p-3 transition-all flex flex-col justify-between gap-2 text-left cursor-pointer min-w-0"
              >
                <div>
                  <div className="text-xs font-bold text-[#f59e0b] flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Quick Jump Sliders</span>
                  </div>
                  <div className="text-[10px] text-zinc-300 mt-1">
                    Stage · Speed · RAWx 3-Slider Engine
                  </div>
                </div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-white pt-2 border-t border-white/10">
                  Open Command Console →
                </div>
              </button>
            </div>
          </section>

          {/* --------------------------------------------------------------
              MODULES C & D: QUICK COMMAND PALETTE + ARCHITECT MANIFESTO
          -------------------------------------------------------------- */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* MODULE C: Quick Command Palette ('/' or instant filter) */}
            <section
              aria-label="HUD Quick Command Palette"
              className="hh-architect-stagger-3 lg:col-span-7 rounded-xl border border-white/10 bg-white/[0.02] overflow-hidden"
            >
              <div className="px-3.5 py-2.5 border-b border-white/10 bg-black/40 flex items-center gap-2.5">
                <Search className="w-4 h-4 text-[#e11d48] shrink-0" />
                <input
                  ref={cmdInputRef}
                  id="hh-architect-cmd-input"
                  type="text"
                  value={commandQuery}
                  onChange={(e) => setCommandQuery(e.target.value)}
                  placeholder="Type '/' or filter portals, sliders, FX, audio..."
                  aria-label="Filter Architect HUD commands and portals"
                  className="flex-1 min-w-0 bg-transparent text-xs text-white placeholder:text-zinc-500 outline-none"
                />
                {commandQuery && (
                  <button
                    type="button"
                    onClick={() => setCommandQuery('')}
                    className="text-[10px] px-2 py-0.5 rounded border border-white/15 text-zinc-300 hover:text-white cursor-pointer"
                  >
                    Clear
                  </button>
                )}
                <span className="text-[9.5px] text-zinc-500 uppercase tracking-wider shrink-0">
                  / Filter
                </span>
              </div>

              <div className="max-h-56 overflow-y-auto divide-y divide-white/6">
                {filteredCommands.length === 0 ? (
                  <div className="py-8 px-4 text-center text-xs text-zinc-400">
                    No matching nodes or commands for &quot;{commandQuery}&quot;.
                  </div>
                ) : (
                  filteredCommands.map((cmd) => (
                    <div
                      key={cmd.id}
                      onMouseEnter={playHoverTick}
                      className="px-3.5 py-2 flex items-center justify-between gap-2 hover:bg-white/[0.04] transition-colors min-w-0"
                    >
                      {cmd.externalUrl ? (
                        <a
                          href={cmd.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={cmd.onExecute}
                          className="flex-1 min-w-0 text-left flex items-center gap-2.5"
                        >
                          <Layers className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-zinc-100 truncate">
                              {cmd.label}
                            </div>
                            <div className="text-[10px] text-zinc-400 truncate">{cmd.detail}</div>
                          </div>
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={cmd.onExecute}
                          className="flex-1 min-w-0 text-left cursor-pointer flex items-center gap-2.5"
                        >
                          <Layers className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-zinc-100 truncate">
                              {cmd.label}
                            </div>
                            <div className="text-[10px] text-zinc-400 truncate">{cmd.detail}</div>
                          </div>
                        </button>
                      )}

                      <div className="flex items-center gap-1.5 shrink-0">
                        {cmd.copyUrl && (
                          <button
                            type="button"
                            onClick={() => void handleCopyUrl(cmd.id, cmd.copyUrl!)}
                            aria-label={`Copy URL for ${cmd.label}`}
                            className="px-2 py-1 rounded border border-white/10 bg-black/30 hover:bg-white/10 text-[9.5px] text-zinc-300 cursor-pointer"
                          >
                            {copiedId === cmd.id ? 'Copied' : 'Copy URL'}
                          </button>
                        )}
                        {cmd.externalUrl ? (
                          <a
                            href={cmd.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={cmd.onExecute}
                            className="px-2 py-1 rounded border border-white/12 bg-white/[0.04] hover:bg-white/[0.1] text-[9.5px] font-bold uppercase tracking-wider text-[#f59e0b]"
                          >
                            {cmd.badge}
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={cmd.onExecute}
                            className="px-2 py-1 rounded border border-white/12 bg-white/[0.04] hover:bg-white/[0.1] text-[9.5px] font-bold uppercase tracking-wider text-[#f59e0b] cursor-pointer"
                          >
                            {cmd.badge}
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* MODULE D: Architect Manifesto & Signature Card */}
            <section
              aria-label="Architect Manifesto and Signature Card"
              className="hh-architect-stagger-4 lg:col-span-5 rounded-xl border border-white/10 bg-white/[0.025] p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-[#f59e0b]">
                  <Shield className="w-3.5 h-3.5 text-[#e11d48]" />
                  <span>Architect Manifesto</span>
                </div>
                <span className="text-[10px] text-zinc-400">Zero-Server Core</span>
              </div>

              <blockquote className="text-sm sm:text-[15px] font-bold leading-snug text-white">
                &ldquo;One Core, Many Worlds — Architected by Rakib Himon&rdquo;
              </blockquote>

              <p className="text-[11px] leading-relaxed text-zinc-400">
                Federated industrial commerce, cinema tooling, and autonomous creative networks operating directly from a resilient, client-first architecture.
              </p>

              <button
                id="hh-architect-note-toggle"
                type="button"
                aria-expanded={isNoteOpen}
                aria-controls="hh-architect-note-drawer"
                onClick={() => {
                  synthRef.current?.playTick(isMuted, 220);
                  setIsNoteOpen((prev) => !prev);
                }}
                onMouseEnter={playHoverTick}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg border border-white/12 bg-black/40 hover:bg-white/[0.06] text-xs font-semibold text-zinc-100 cursor-pointer transition-colors"
              >
                <span>Architect&apos;s Note</span>
                <ChevronDown
                  className={`w-4 h-4 text-[#f59e0b] transition-transform duration-200 ${
                    isNoteOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isNoteOpen && (
                <div
                  id="hh-architect-note-drawer"
                  className="rounded-lg border border-white/10 bg-black/50 p-3 text-[11px] leading-relaxed text-zinc-300 space-y-2"
                >
                  <p>
                    Built on a zero-server philosophy: deterministic local state, instant edge routing, and zero single points of failure across every HANDS &amp; HEAD, RAWx, and Arutemika export channel.
                  </p>
                  <p className="text-zinc-400">
                    25+ years of tactile manufacturing craft meets autonomous software systems—engineered so factories, studios, and storefronts move as one coherent organism.
                  </p>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
