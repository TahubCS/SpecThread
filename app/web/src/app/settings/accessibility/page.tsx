import type { Metadata } from "next";
import { getPreferences } from "@/lib/preference-data";
import { AccessibilityForm } from "./form";

export const metadata: Metadata = { title: "Accessibility settings", robots: { index: false, follow: false } };

export default async function AccessibilityPage() {
  const { reduceMotion, textSize, underlineLinks } = await getPreferences();
  return (
    <div className="scaffold-page account-page">
      <header className="scaffold-heading">
        <h1>Accessibility settings</h1>
        <p>Choose how motion, text, and links appear on every device.</p>
      </header>
      <AccessibilityForm initial={{ reduceMotion, textSize, underlineLinks }} />
    </div>
  );
}
