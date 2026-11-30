"use client";

import { useActionState } from "react";
import { linkUnlinkedItem } from "@/app/projects/evidence-actions";
import styles from "./unlinked.module.css";

/** Links one unlinked issue or pull request to a chosen active requirement (US-54). */
export function UnlinkedLinkForm({ projectId, number, label, requirements }: {
  projectId: string; number: number; label: string; requirements: { id: string; title: string }[];
}) {
  const [state, action, pending] = useActionState(linkUnlinkedItem.bind(null, projectId, number), { error: null });
  const field = `link-${number}`;

  return (
    <form className={styles.link} action={action} aria-label={`Link ${label}`}>
      <label htmlFor={field}>Link to</label>
      <select id={field} name="requirementId" defaultValue="" required disabled={pending}
        aria-describedby={state.error ? `${field}-error` : undefined}>
        <option value="" disabled>Choose a requirement</option>
        {requirements.map(requirement => <option key={requirement.id} value={requirement.id}>{requirement.title}</option>)}
      </select>
      <button className="button secondary" type="submit" disabled={pending}>{pending ? "Linking..." : "Link"}</button>
      {state.error && <p id={`${field}-error`} role="alert" className={styles.error}>{state.error}</p>}
    </form>
  );
}
