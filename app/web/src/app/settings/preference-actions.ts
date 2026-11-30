"use server";

import { revalidatePath } from "next/cache";
import { apiFetch } from "@/lib/api";
import { parsePreferences, readStartChoice } from "@/lib/preferences";
import { fieldError } from "@/lib/projects";

/** What the form shows after a save: the submitted choices, so a refused or failed save keeps them. */
export type PreferencesFormState = {
  timeZone: string;
  start: string;
  showArchivedRequirements: boolean;
  errors: { timeZone?: string; start?: string; showArchivedRequirements?: string; form?: string };
  saved: boolean;
  updatedAt: string | null;
  /** Counts results, so the form is rebuilt from the submitted choices after each one (React resets forms after an action). */
  attempt: number;
};

const FAILED = "Your preferences could not be saved. Please try again.";

/** Saves the user's preferences (US-37) and refreshes every page so dates and lists follow them. */
export async function savePreferences(previous: PreferencesFormState, formData: FormData): Promise<PreferencesFormState> {
  const timeZone = String(formData.get("timeZone") ?? "").trim();
  const start = String(formData.get("start") ?? "");
  const showArchivedRequirements = formData.get("showArchivedRequirements") === "on";
  const submitted = { timeZone, start, showArchivedRequirements, saved: false, updatedAt: previous.updatedAt, attempt: previous.attempt + 1 };
  const choice = readStartChoice(start);
  if (!timeZone) return { ...submitted, errors: { timeZone: "Choose a time zone from the list." } };
  if (!choice) return { ...submitted, errors: { start: "Choose Dashboard, Projects, or one of your teams." } };

  let updatedAt: string | null;
  try {
    const response = await apiFetch("/me/preferences", {
      method: "PUT", body: JSON.stringify({ timeZone, ...choice, showArchivedRequirements }),
    });
    if (response.status === 400) {
      const problem: unknown = await response.json();
      const errors = {
        timeZone: fieldError(problem, "timeZone") ?? undefined,
        start: fieldError(problem, "startPage") ?? fieldError(problem, "startTeamId") ?? undefined,
        showArchivedRequirements: fieldError(problem, "showArchivedRequirements") ?? undefined,
      };
      return { ...submitted, errors: Object.values(errors).some(Boolean) ? errors : { form: FAILED } };
    }
    if (!response.ok) throw new Error(`Save preferences returned ${response.status}.`);
    updatedAt = parsePreferences(await response.json()).updatedAt;
  } catch (error) {
    console.error("Save preferences failed", error instanceof Error ? error.message : "unknown error");
    return { ...submitted, errors: { form: FAILED } };
  }
  revalidatePath("/", "layout");
  return { ...submitted, errors: {}, saved: true, updatedAt };
}
