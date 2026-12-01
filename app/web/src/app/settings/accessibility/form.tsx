"use client";

import { useActionState } from "react";
import type { Accessibility } from "@/lib/preferences";
import { saveAccessibility } from "./actions";

export function AccessibilityForm({ initial }: { initial: Accessibility }) {
  const [state, action, pending] = useActionState(saveAccessibility, { ...initial, attempt: 0 });

  return (
    <form className="panel stack" action={action} key={state.attempt} aria-label="Accessibility preferences">
      <div className="field">
        <label htmlFor="reduceMotion">Reduce motion</label>
        <select id="reduceMotion" name="reduceMotion" defaultValue={state.reduceMotion}>
          <option value="system">Follow system</option>
          <option value="always">Always</option>
          <option value="never">Never</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="textSize">Text size</label>
        <select id="textSize" name="textSize" defaultValue={state.textSize}>
          <option value="default">Default</option>
          <option value="large">Large</option>
          <option value="larger">Larger</option>
        </select>
      </div>
      <label className="form-actions">
        <input type="checkbox" name="underlineLinks" defaultChecked={state.underlineLinks} />
        <span>Always underline links</span>
      </label>
      <div className="form-actions">
        <button className="button" type="submit" disabled={pending}>{pending ? "Saving..." : "Save accessibility preferences"}</button>
        {!pending && state.attempt > 0 && !state.error && <span role="status">Saved</span>}
      </div>
      {state.error && <p role="alert" className="notice notice-error">{state.error}</p>}
    </form>
  );
}
