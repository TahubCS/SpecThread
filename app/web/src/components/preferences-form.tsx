"use client";

import { useActionState, useRef, useState } from "react";
import { savePreferences, type PreferencesFormState } from "@/app/settings/preference-actions";
import { matchDeviceZone } from "@/lib/preferences";
import { formatDateTime } from "@/lib/projects";
import styles from "./preferences-form.module.css";

/**
 * The Preferences form (US-37): time zone, start page, and whether requirement lists show archived
 * requirements. A refused or failed save keeps what was chosen and says why next to the field.
 */
export function PreferencesForm({ initial, timeZones, teams }: {
  initial: PreferencesFormState;
  timeZones: string[];
  teams: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(savePreferences, initial);
  const zone = useRef<HTMLSelectElement>(null);
  const [deviceNote, setDeviceNote] = useState<string | null>(null);
  // A stored zone this list lacks stays selectable, so saving other choices doesn't change it.
  const zones = timeZones.includes(state.timeZone) ? timeZones : [state.timeZone, ...timeZones];

  function fillDeviceZone() {
    const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const match = device ? matchDeviceZone(device, zones) : null;
    if (zone.current && match) {
      zone.current.value = match;
      setDeviceNote(`Chose ${match.replaceAll("_", " ")}. Save to keep it.`);
    } else {
      setDeviceNote(`This device's time zone${device ? ` (${device})` : ""} isn't in the list. Choose the closest one.`);
    }
  }

  return (
    <form className={`panel stack ${styles.form}`} action={action} aria-label="Preferences" key={state.attempt}>
      {state.errors.form && <p role="alert" className="notice notice-error">{state.errors.form}</p>}
      <div className="field">
        <label htmlFor="timeZone">Time zone</label>
        <div className="form-actions">
          <select id="timeZone" name="timeZone" ref={zone} defaultValue={state.timeZone}
            aria-describedby={`timeZone-help${state.errors.timeZone ? " timeZone-error" : ""}`} aria-invalid={Boolean(state.errors.timeZone)}>
            {zones.map(name => <option key={name} value={name}>{name.replaceAll("_", " ")}</option>)}
          </select>
          <button className="button secondary" type="button" onClick={fillDeviceZone}>Use this device&apos;s time zone</button>
        </div>
        {deviceNote && <p role="status" className="muted">{deviceNote}</p>}
        <p id="timeZone-help" className="muted">Dates and times on SpecThread pages use this zone. Emails and PDF exports stay in UTC.</p>
        {state.errors.timeZone && <p id="timeZone-error" role="alert" className="notice notice-error">{state.errors.timeZone}</p>}
      </div>
      <div className="field">
        <label htmlFor="start">Start page</label>
        <select id="start" name="start" defaultValue={state.start}
          aria-describedby={`start-help${state.errors.start ? " start-error" : ""}`} aria-invalid={Boolean(state.errors.start)}>
          <option value="dashboard">Dashboard</option>
          <option value="projects">Projects</option>
          {teams.map(team => <option key={team.id} value={`team:${team.id}`}>{team.name} projects</option>)}
        </select>
        <p id="start-help" className="muted">Where signing in and Back to app take you.</p>
        {state.errors.start && <p id="start-error" role="alert" className="notice notice-error">{state.errors.start}</p>}
      </div>
      <div className="field">
        <label className={styles.checkbox}>
          <input type="checkbox" name="showArchivedRequirements" defaultChecked={state.showArchivedRequirements} />
          <span>Show archived requirements below a project&apos;s requirements</span>
        </label>
        {state.errors.showArchivedRequirements && <p role="alert" className="notice notice-error">{state.errors.showArchivedRequirements}</p>}
      </div>
      <div className="field">
        <label htmlFor="theme">Theme</label>
        <select id="theme" name="theme" defaultValue={state.theme} aria-invalid={Boolean(state.errors.theme)}
          aria-describedby={state.errors.theme ? "theme-error" : undefined}>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
          <option value="system">System</option>
        </select>
        {state.errors.theme && <p id="theme-error" role="alert" className="notice notice-error">{state.errors.theme}</p>}
      </div>
      <div className="form-actions">
        <button className="button" type="submit" disabled={pending}>{pending ? "Saving..." : "Save preferences"}</button>
        {state.saved && !pending && <span role="status" className="muted">Saved</span>}
      </div>
      {state.updatedAt && <p className="muted">Last saved {formatDateTime(state.updatedAt, state.timeZone)}</p>}
    </form>
  );
}
