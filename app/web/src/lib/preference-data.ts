import "server-only";
import { cookies } from "next/headers";
import { requestSession } from "./teams";
import { cache } from "react";
import { apiFetch } from "./api";
import { DEFAULT_PREFERENCES, parsePreferences, parseTimeZones, isTheme, THEME_COOKIE, type Preferences } from "./preferences";
import { usableTimeZone } from "./projects";

/** The signed-in user's preferences, read once per render. Throws when they can't be read. */
export const getPreferences = cache(async (): Promise<Preferences> => {
  const response = await apiFetch("/me/preferences");
  if (!response.ok) throw new Error(`GET /me/preferences returned ${response.status}.`);
  return parsePreferences(await response.json());
});

/**
 * Preferences for showing a page: the user's when they can be read, else the defaults, so a failed
 * read changes how dates read but never breaks the page. Logs a fixed message only.
 */
export const displayPreferences = cache(async (): Promise<Preferences> => {
  try {
    return await getPreferences();
  } catch (error) {
    console.error("Reading preferences failed; showing defaults.", error instanceof Error ? error.name : "unknown error");
    return DEFAULT_PREFERENCES;
  }
});

/** The time zones the API accepts, UTC first. Throws when they can't be read. */
export async function getTimeZones(): Promise<string[]> {
  const response = await apiFetch("/time-zones");
  if (!response.ok) throw new Error(`GET /time-zones returned ${response.status}.`);
  return parseTimeZones(await response.json());
}

/** The time zone dates are shown in on this page. */
export async function getTimeZone(): Promise<string> {
  return usableTimeZone((await displayPreferences()).timeZone);
}

/** Account settings win over the device cookie, which also carries the theme to signed-out pages. */
export async function displayAppearance() {
  const deviceTheme = (await cookies()).get(THEME_COOKIE)?.value;
  try {
    if (await requestSession()) return await getPreferences();
  } catch {
    console.warn("Reading display preferences failed.");
  }
  return { ...DEFAULT_PREFERENCES, theme: isTheme(deviceTheme) ? deviceTheme : "light" };
}
