/**
 * Strict Hostname Device Lock for HANDS & HEAD Ecosystem
 *
 * Rules:
 * - ONLY `mobile.handsandhead.com` renders the dedicated Mobile UI mode.
 * - `storyboard`, `gapcut`, `gaptoon`, `gapshot`, and `bumbit` subdomains ALWAYS render
 *   the full Desktop Studio UI regardless of physical screen width.
 */

export type StudioSubdomainKey = 'storyboard' | 'gapcut' | 'gaptoon' | 'gapshot' | 'bumbit';

export type HostnameDeviceMode = 'mobile' | 'desktop-studio' | 'desktop-default';

export interface HostnameDeviceLockState {
  readonly hostname: string;
  readonly mode: HostnameDeviceMode;
  readonly isMobileUiHost: boolean;
  readonly isLockedDesktopStudioHost: boolean;
  readonly studioApp: StudioSubdomainKey | null;
  readonly minDesktopWidthPx: number | null;
}

export const MOBILE_UI_HOSTNAME = 'mobile.handsandhead.com';

export const DESKTOP_STUDIO_SUBDOMAINS: readonly StudioSubdomainKey[] = [
  'storyboard',
  'gapcut',
  'gaptoon',
  'gapshot',
  'bumbit',
] as const;

export function resolveHostnameDeviceLock(rawHostname?: string): HostnameDeviceLockState {
  const hostname = (
    rawHostname ?? (typeof window !== 'undefined' ? window.location.hostname : '')
  )
    .trim()
    .toLowerCase();

  if (hostname === MOBILE_UI_HOSTNAME) {
    return {
      hostname,
      mode: 'mobile',
      isMobileUiHost: true,
      isLockedDesktopStudioHost: false,
      studioApp: null,
      minDesktopWidthPx: null,
    };
  }

  const matchedStudio =
    DESKTOP_STUDIO_SUBDOMAINS.find(
      (sub) => hostname === `${sub}.handsandhead.com` || hostname.startsWith(`${sub}.`)
    ) ?? null;

  if (matchedStudio !== null) {
    return {
      hostname,
      mode: 'desktop-studio',
      isMobileUiHost: false,
      isLockedDesktopStudioHost: true,
      studioApp: matchedStudio,
      minDesktopWidthPx: 1280,
    };
  }

  return {
    hostname,
    mode: 'desktop-default',
    isMobileUiHost: false,
    isLockedDesktopStudioHost: false,
    studioApp: null,
    minDesktopWidthPx: null,
  };
}

export function applyHostnameDeviceLockToDocument(lock: HostnameDeviceLockState): void {
  if (typeof document === 'undefined') return;

  const html = document.documentElement;
  html.setAttribute('data-device-mode', lock.mode);
  html.setAttribute('data-studio-host', lock.studioApp ?? 'core');

  const viewportMeta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (lock.isLockedDesktopStudioHost && lock.minDesktopWidthPx) {
    const desktopViewport = `width=${lock.minDesktopWidthPx}, initial-scale=1.0`;
    if (viewportMeta) {
      viewportMeta.setAttribute('content', desktopViewport);
    } else {
      const meta = document.createElement('meta');
      meta.name = 'viewport';
      meta.content = desktopViewport;
      document.head.appendChild(meta);
    }
  } else if (lock.isMobileUiHost && viewportMeta) {
    viewportMeta.setAttribute('content', 'width=device-width, initial-scale=1.0');
  }
}
// END OF FILE: src/utils/hostnameDeviceLock.ts
