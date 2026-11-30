"use client";

import { useActionState } from "react";
import { saveNotificationSettings, type NotificationFormState } from "@/app/settings/notification-actions";
import { formatDateTime } from "@/lib/projects";
import styles from "./preferences-form.module.css";
import { useTimeZone } from "./time-zone";

/**
 * Notification settings (US-39): one switch for comment emails. A failed save keeps the choice and
 * says so; nothing changes until Save is pressed.
 */
export function NotificationSettingsForm({ initial }: { initial: NotificationFormState }) {
  const [state, action, pending] = useActionState(saveNotificationSettings, initial);
  const timeZone = useTimeZone();
  return (
    <form className={`panel stack ${styles.form}`} action={action} aria-label="Notification settings" key={state.attempt}>
      {state.error && <p role="alert" className="notice notice-error">{state.error}</p>}
      <div className="field">
        <label className={styles.checkbox}>
          <input type="checkbox" role="switch" name="commentEmails" defaultChecked={state.commentEmails} aria-describedby="commentEmails-help" />
          <span>Email me about comments on requirements</span>
        </label>
        <p id="commentEmails-help" className="muted">
          Sent when someone comments on a requirement you wrote or discussed, or replies to your comment. When this is off, you
          can still read every discussion on the requirement&apos;s page.
        </p>
      </div>
      <div className="form-actions">
        <button className="button" type="submit" disabled={pending}>{pending ? "Saving..." : "Save notification settings"}</button>
        {state.saved && !pending && <span role="status" className="muted">Saved</span>}
      </div>
      {state.updatedAt && <p className="muted">Last saved {formatDateTime(state.updatedAt, timeZone)}</p>}
    </form>
  );
}
