import { expect, test } from "@playwright/test";
import {
  DEFAULT_PREFERENCES, matchDeviceZone, parsePreferences, parseTimeZones, readStartChoice, startChoice, startPath,
} from "../../app/web/src/lib/preferences";
import { formatDate, formatDateTime, usableTimeZone } from "../../app/web/src/lib/projects";

// US-37 (ADR-075): preferences and dates in the user's time zone, without a browser.
const team = "0b9e6c1e-2f43-4c3c-9b51-3b6f0c1f8a11";

test("preferences are accepted only in the documented shape", () => {
  expect(parsePreferences({ ...DEFAULT_PREFERENCES })).toEqual(DEFAULT_PREFERENCES);
  const saved = { reduceMotion: "system", textSize: "default", underlineLinks: false, theme: "light", timeZone: "Asia/Tokyo", startPage: "team", startTeamId: team, showArchivedRequirements: true, updatedAt: "2026-11-30T10:00:00Z" };
  expect(parsePreferences(saved)).toEqual(saved);
  for (const bad of [
    null, {}, { ...saved, timeZone: "" }, { ...saved, timeZone: "A".repeat(65) }, { ...saved, startPage: "settings" },
    { ...saved, startTeamId: null }, { ...saved, startPage: "projects" }, { ...saved, startTeamId: "not-a-team" },
    { ...saved, showArchivedRequirements: "yes" }, { ...saved, updatedAt: "yesterday" },
  ]) expect(() => parsePreferences(bad), JSON.stringify(bad)).toThrow();
});

test("the start page opens the dashboard, Projects, or a team's projects", () => {
  expect(startPath({ startPage: "dashboard", startTeamId: null })).toBe("/dashboard");
  expect(startPath({ startPage: "projects", startTeamId: null })).toBe("/projects");
  expect(startPath({ startPage: "team", startTeamId: team })).toBe(`/teams/${team}/projects`);
  expect(startPath({ startPage: "team", startTeamId: null })).toBe("/dashboard");
  expect(startChoice({ startPage: "team", startTeamId: team })).toBe(`team:${team}`);
  expect(readStartChoice(`team:${team}`)).toEqual({ startPage: "team", startTeamId: team });
  expect(readStartChoice("projects")).toEqual({ startPage: "projects", startTeamId: null });
  for (const bad of ["team", "team:", "team:../../x", "settings", null, 3]) expect(readStartChoice(bad), String(bad)).toBeNull();
});

test("time zones come from the API, UTC first and then by name, and the device's zone matches through aliases", () => {
  expect(parseTimeZones(["Europe/London", "UTC", "Asia/Kolkata", "America/New_York", "Asia/Kolkata"]))
    .toEqual(["UTC", "America/New_York", "Asia/Kolkata", "Europe/London"]);
  for (const bad of [null, {}, [1], [""], ["A".repeat(65)]]) expect(() => parseTimeZones(bad), JSON.stringify(bad)).toThrow();
  const zones = ["UTC", "America/New_York", "Asia/Kolkata"];
  expect(matchDeviceZone("America/New_York", zones)).toBe("America/New_York");
  // A browser may name the zone by its older alias; the server lists the current name.
  expect(matchDeviceZone("Asia/Calcutta", zones)).toBe("Asia/Kolkata");
  expect(matchDeviceZone("Europe/Paris", zones)).toBeNull();
  expect(matchDeviceZone("Mars/Olympus_Mons", zones)).toBeNull();
});

test("dates read in the chosen zone, times name it, and UTC reads as before", () => {
  const late = "2026-01-01T03:30:00Z";
  expect(formatDate(late)).toBe("Jan 1, 2026");
  expect(formatDateTime(late)).toBe("Jan 1, 2026, 3:30 AM UTC");
  expect(formatDate(late, "America/New_York")).toBe("Dec 31, 2025");
  expect(formatDateTime(late, "America/New_York")).toBe("Dec 31, 2025, 10:30 PM EST");
  expect(formatDateTime("2026-07-01T12:00:00Z", "America/New_York")).toBe("Jul 1, 2026, 8:00 AM EDT");
  expect(formatDateTime(late, "Asia/Kolkata")).toBe("Jan 1, 2026, 9:00 AM GMT+5:30");
  // A name this runtime doesn't know falls back to UTC instead of breaking the page.
  expect(usableTimeZone("Mars/Olympus_Mons")).toBe("UTC");
  expect(usableTimeZone(null)).toBe("UTC");
  expect(formatDateTime(late, "Mars/Olympus_Mons")).toBe("Jan 1, 2026, 3:30 AM UTC");
});
