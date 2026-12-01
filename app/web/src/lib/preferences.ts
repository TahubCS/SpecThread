/**
 * A user's preferences (US-37, ADR-075): time zone, start page, and whether requirement lists show
 * archived requirements by default. Pure functions; the loader is in preference-data.ts.
 */

export type StartPage = "dashboard" | "projects" | "team";

export type Theme = "light" | "dark" | "system";
export const THEME_COOKIE = "specthread-theme";

export function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark" || value === "system";
}

export type ReduceMotion = "system" | "always" | "never";
export type TextSize = "default" | "large" | "larger";

export const DEFAULT_ACCESSIBILITY = { reduceMotion: "system", textSize: "default", underlineLinks: false } as const;

export function isReduceMotion(value: unknown): value is ReduceMotion {
  return value === "system" || value === "always" || value === "never";
}

export function isTextSize(value: unknown): value is TextSize {
  return value === "default" || value === "large" || value === "larger";
}

export type Accessibility = { reduceMotion: ReduceMotion; textSize: TextSize; underlineLinks: boolean };

export type Preferences = Accessibility & {
  theme: Theme;
  timeZone: string;
  startPage: StartPage;
  startTeamId: string | null;
  showArchivedRequirements: boolean;
  updatedAt: string | null;
};

export const DEFAULT_PREFERENCES: Preferences = {
  ...DEFAULT_ACCESSIBILITY, theme: "light", timeZone: "UTC", startPage: "dashboard", startTeamId: null, showArchivedRequirements: false, updatedAt: null,
};

const isStartPage = (value: unknown): value is StartPage => value === "dashboard" || value === "projects" || value === "team";
const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

/** Validates preferences from an API response. Throws when the shape is not the documented one. */
export function parsePreferences(value: unknown): Preferences {
  const item = value as Record<string, unknown> | null;
  if (typeof item !== "object" || item === null || typeof item.timeZone !== "string" || item.timeZone.length === 0 ||
      item.timeZone.length > 64 || !isStartPage(item.startPage) ||
      (item.startTeamId !== null && (typeof item.startTeamId !== "string" || !uuid.test(item.startTeamId))) ||
      (item.startPage === "team") !== (item.startTeamId !== null) || typeof item.showArchivedRequirements !== "boolean" ||
      (item.updatedAt !== null && (typeof item.updatedAt !== "string" || Number.isNaN(Date.parse(item.updatedAt))))) {
    throw new Error("The API returned unexpected preferences.");
  }
  return {
    theme: isTheme(item.theme) ? item.theme : "light",
    reduceMotion: isReduceMotion(item.reduceMotion) ? item.reduceMotion : "system",
    textSize: isTextSize(item.textSize) ? item.textSize : "default",
    underlineLinks: item.underlineLinks === true,
    timeZone: item.timeZone, startPage: item.startPage, startTeamId: item.startTeamId as string | null,
    showArchivedRequirements: item.showArchivedRequirements, updatedAt: item.updatedAt as string | null,
  };
}

/** Where signing in and "Back to app" go. */
export function startPath(preferences: Pick<Preferences, "startPage" | "startTeamId">): string {
  if (preferences.startPage === "projects") return "/projects";
  if (preferences.startPage === "team" && preferences.startTeamId) return `/teams/${preferences.startTeamId}/projects`;
  return "/dashboard";
}

/**
 * Validates the API's list of time zones it accepts and orders it UTC first, then by name. The
 * list comes from the server because browsers and servers name some zones differently (such as
 * Asia/Calcutta and Asia/Kolkata); offering only the server's names means a choice is never refused.
 */
export function parseTimeZones(value: unknown): string[] {
  if (!Array.isArray(value) || value.some(zone => typeof zone !== "string" || zone.length === 0 || zone.length > 64)) {
    throw new Error("The API returned an unexpected time zone list.");
  }
  return ["UTC", ...[...new Set(value as string[])].filter(zone => zone !== "UTC").sort((a, b) => a.localeCompare(b))];
}

/**
 * Finds the listed zone that is this device's zone, comparing the names the runtime resolves them
 * to, so an alias on either side still matches. Null when none does.
 */
export function matchDeviceZone(device: string, zones: readonly string[]): string | null {
  if (zones.includes(device)) return device;
  const resolve = (zone: string) => {
    try {
      return new Intl.DateTimeFormat("en", { timeZone: zone }).resolvedOptions().timeZone;
    } catch {
      return null;
    }
  };
  const target = resolve(device);
  return target ? zones.find(zone => resolve(zone) === target) ?? null : null;
}

/** The start page choice as a form value: "dashboard", "projects", or "team:<id>". */
export function startChoice(preferences: Pick<Preferences, "startPage" | "startTeamId">): string {
  return preferences.startPage === "team" && preferences.startTeamId ? `team:${preferences.startTeamId}` : preferences.startPage;
}

/** Reads a start page form value back into what the API takes, or null when it is not one. */
export function readStartChoice(value: unknown): { startPage: StartPage; startTeamId: string | null } | null {
  if (value === "dashboard" || value === "projects") return { startPage: value, startTeamId: null };
  if (typeof value === "string" && value.startsWith("team:") && uuid.test(value.slice(5))) return { startPage: "team", startTeamId: value.slice(5) };
  return null;
}
