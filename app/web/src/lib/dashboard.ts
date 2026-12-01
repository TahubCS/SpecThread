import { setupSteps, type SetupFacts, type SetupStep } from "./getting-started";

/** How many waiting requirements and recent changes the dashboard shows before linking to the full page (ADR-098). */
export const DASHBOARD_LIMIT = 5;

/** The first DASHBOARD_LIMIT items, and how many more the full page has. */
export function firstFew<T>(items: readonly T[], limit = DASHBOARD_LIMIT): { shown: T[]; more: number } {
  return { shown: items.slice(0, limit), more: Math.max(0, items.length - limit) };
}

/**
 * The getting-started steps still open, for the dashboard (ADR-098): null once every step is done,
 * so the checklist leaves the dashboard. A step that couldn't be checked counts as open, so nothing
 * is hidden on a guess.
 */
export function openSetupSteps(facts: SetupFacts): { steps: SetupStep[]; done: number; total: number } | null {
  const steps = setupSteps(facts);
  const open = steps.filter(step => step.done !== true);
  return open.length === 0 ? null : { steps: open, done: steps.length - open.length, total: steps.length };
}
