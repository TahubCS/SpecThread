"use server";

import { revalidatePath } from "next/cache";
import { apiFetch } from "@/lib/api";
import { isReduceMotion, isTextSize, type Accessibility } from "@/lib/preferences";

export type AccessibilityFormState = Accessibility & { attempt: number; error?: string };

export async function saveAccessibility(previous: AccessibilityFormState, form: FormData): Promise<AccessibilityFormState> {
  const reduceMotion = form.get("reduceMotion");
  const textSize = form.get("textSize");
  const underlineLinks = form.get("underlineLinks") === "on";
  const attempt = previous.attempt + 1;
  if (!isReduceMotion(reduceMotion) || !isTextSize(textSize)) {
    return { ...previous, attempt, error: "Choose a motion preference and text size." };
  }

  const submitted = { reduceMotion, textSize, underlineLinks };
  const failed = { ...submitted, attempt, error: "Your accessibility preferences could not be saved. Please try again." };
  try {
    const response = await apiFetch("/me/preferences/accessibility", {
      method: "PUT", body: JSON.stringify(submitted),
    });
    if (!response.ok) return failed;
  } catch {
    return failed;
  }
  revalidatePath("/", "layout");
  return { ...submitted, attempt };
}
