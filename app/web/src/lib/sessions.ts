/**
 * Turns Better Auth's session list into what the Sessions page shows (US-41, ADR-072).
 * Session tokens stay on the server: rows carry only the session ID, the device, and times.
 * IP addresses are stored by Better Auth but never shown.
 */

/** One session as Better Auth lists it; only the fields used here. */
export type StoredSession = {
  id: string;
  token: string;
  userAgent?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
};

/** A session as the page shows it. Times are ISO strings. */
export type SessionRow = {
  id: string;
  device: string;
  signedInAt: string;
  lastActiveAt: string;
  current: boolean;
};

// Order matters: Edge, Opera, and Samsung Internet also name Chrome, and Chrome also names Safari.
const browsers: [RegExp, string][] = [
  [/\bEdg(e|A|iOS)?\//, "Edge"],
  [/\b(OPR|Opera)\//, "Opera"],
  [/\bSamsungBrowser\//, "Samsung Internet"],
  [/\b(Firefox|FxiOS)\//, "Firefox"],
  [/\b(HeadlessChrome|Chrome|CriOS|Chromium)\//, "Chrome"],
  [/\bVersion\/[\d.]+.*\bSafari\//, "Safari"],
];

// Android and iOS before Linux and macOS, whose names their user agents also contain.
const systems: [RegExp, string][] = [
  [/\bAndroid\b/, "Android"],
  [/\b(iPhone|iPad|iPod)\b/, "iOS"],
  [/\bWindows\b/, "Windows"],
  [/\bCrOS\b/, "ChromeOS"],
  [/\b(Macintosh|Mac OS X)\b/, "macOS"],
  [/\bLinux\b/, "Linux"],
];

/** Names the browser and operating system in a user agent, such as "Firefox on Windows". */
export function describeDevice(userAgent: string | null | undefined): string {
  const agent = (userAgent ?? "").slice(0, 512);
  const browser = browsers.find(([pattern]) => pattern.test(agent))?.[1];
  const system = systems.find(([pattern]) => pattern.test(agent))?.[1];
  if (browser && system) return `${browser} on ${system}`;
  if (browser) return `${browser} on an unknown system`;
  if (system) return `Unknown browser on ${system}`;
  return "Unknown device";
}

const iso = (value: Date | string) => new Date(value).toISOString();

/**
 * Lists sessions for display: this device first, then the most recently active.
 * `currentToken` only marks this device's row; no token leaves this function.
 */
export function toSessionRows(sessions: readonly StoredSession[], currentToken: string): SessionRow[] {
  return sessions
    .map(session => ({
      id: session.id,
      device: describeDevice(session.userAgent),
      signedInAt: iso(session.createdAt),
      lastActiveAt: iso(session.updatedAt),
      current: session.token === currentToken,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current) || b.lastActiveAt.localeCompare(a.lastActiveAt) || a.id.localeCompare(b.id));
}

/** True when Better Auth refused because the session was signed in too long ago to list sessions. */
export function isSessionNotFresh(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("body" in error)) return false;
  const body = (error as { body?: unknown }).body;
  return typeof body === "object" && body !== null && (body as { code?: unknown }).code === "SESSION_NOT_FRESH";
}

/** The sign-in page address that returns here after the user signs in again. */
export const SIGN_IN_AGAIN_PATH = `/login?next=${encodeURIComponent("/settings/sessions")}`;
