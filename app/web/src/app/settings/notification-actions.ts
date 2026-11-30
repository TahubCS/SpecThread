"use server";

import { revalidatePath } from "next/cache";
import { apiFetch } from "@/lib/api";
import { parseNotificationSettings } from "@/lib/notification-settings";

/** What the form shows after a save: the submitted choice, so a failed save keeps it. */
export type NotificationFormState = {
  commentEmails: boolean;
  error: string | null;
  saved: boolean;
  updatedAt: string | null;
  /** Counts results, so the form is rebuilt from the submitted choice after each one (React resets forms after an action). */
  attempt: number;
};

const FAILED = "Your notification settings could not be saved. Please try again.";

/** Saves whether the signed-in user gets comment emails (US-39). */
export async function saveNotificationSettings(previous: NotificationFormState, formData: FormData): Promise<NotificationFormState> {
  const commentEmails = formData.get("commentEmails") === "on";
  const submitted = { commentEmails, saved: false, updatedAt: previous.updatedAt, attempt: previous.attempt + 1 };
  let updatedAt: string | null;
  try {
    const response = await apiFetch("/me/notification-settings", { method: "PUT", body: JSON.stringify({ commentEmails }) });
    if (!response.ok) throw new Error(`Save notification settings returned ${response.status}.`);
    updatedAt = parseNotificationSettings(await response.json()).updatedAt;
  } catch (error) {
    console.error("Save notification settings failed", error instanceof Error ? error.message : "unknown error");
    return { ...submitted, error: FAILED };
  }
  revalidatePath("/settings/notifications");
  return { ...submitted, error: null, saved: true, updatedAt };
}
