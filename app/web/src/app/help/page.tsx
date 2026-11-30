import type { Metadata } from "next";
import { HelpIndex } from "@/components/help-index";
import { HELP_ARTICLES } from "@/lib/help-articles";

export const metadata: Metadata = { title: "Help" };

/** Lists every help article (US-36, ADR-079), with a search box that filters them by title and summary. */
export default function HelpPage() {
  return (
    <div className="scaffold-page account-page">
      <header className="scaffold-heading">
        <h1>Help</h1>
        <p>Short guides to tracing requirements to their evidence in SpecThread.</p>
      </header>
      <HelpIndex articles={HELP_ARTICLES.map(({ slug, title, summary }) => ({ slug, title, summary }))} />
    </div>
  );
}
