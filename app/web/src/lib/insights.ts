import type { RequirementSummary } from "./projects";
import { isAccepted } from "./reviews";
import { waitingReason } from "./review-queue";

const DAY = 86_400_000;

/** The middle value of a list of numbers, or null for none. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** A length of time in whole days, as the page says it: "less than a day", "1 day", "12 days". */
export function daysText(days: number): string {
  if (days < 1) return "less than a day";
  const whole = Math.round(days);
  return whole === 1 ? "1 day" : `${whole} days`;
}

/** The calendar date of an instant in a time zone, as YYYY-MM-DD. */
function localDate(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);
}

/** The Monday starting the week that contains a YYYY-MM-DD date, as YYYY-MM-DD. */
function weekStart(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  return day.toISOString().slice(0, 10);
}

export type ProjectInsights = {
  active: number; evidenceComplete: number; accepted: number;
  /** Median days from creation to the current decision, over requirements whose decision is current. */
  daysToDecision: number | null; decided: number;
  /** For requirements waiting for a decision: median and longest days since their last change. */
  waiting: number; medianWaitingDays: number | null; longestWaiting: { title: string; id: string; days: number } | null;
  /** Requirements created in each of the last weeks, oldest first, weeks starting on Monday in the viewer's time zone. */
  weeks: { start: string; created: number }[];
};

/**
 * Project insights (US-58, ADR-090), from the project's active requirements as listed: progress
 * toward sign-off, how long current decisions took, how long waiting ones have waited, and how
 * many requirements were created each week. `now` and `timeZone` make it repeatable.
 */
export function projectInsights(requirements: RequirementSummary[], now: Date, timeZone: string, weekCount = 8): ProjectInsights {
  const active = requirements.filter(requirement => requirement.archivedAt === null);
  const decided: number[] = [];
  const waiting: { title: string; id: string; days: number }[] = [];
  for (const requirement of active) {
    if (waitingReason(requirement.review) === null && requirement.review) {
      decided.push(Math.max(0, Date.parse(requirement.review.decidedAt) - Date.parse(requirement.createdAt)) / DAY);
    } else {
      waiting.push({ title: requirement.title, id: requirement.id, days: Math.max(0, now.getTime() - Date.parse(requirement.updatedAt)) / DAY });
    }
  }

  const thisWeek = weekStart(localDate(now, timeZone));
  const weeks = Array.from({ length: weekCount }, (_, index) => {
    const start = new Date(`${thisWeek}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate() - 7 * (weekCount - 1 - index));
    return { start: start.toISOString().slice(0, 10), created: 0 };
  });
  for (const requirement of active) {
    const week = weeks.find(entry => entry.start === weekStart(localDate(new Date(requirement.createdAt), timeZone)));
    if (week) week.created++;
  }

  return {
    active: active.length,
    evidenceComplete: active.filter(requirement => requirement.evidenceComplete).length,
    accepted: active.filter(requirement => isAccepted(requirement.review)).length,
    daysToDecision: median(decided), decided: decided.length,
    waiting: waiting.length, medianWaitingDays: median(waiting.map(entry => entry.days)),
    longestWaiting: waiting.reduce<(typeof waiting)[number] | null>((longest, entry) => !longest || entry.days > longest.days ? entry : longest, null),
    weeks,
  };
}

/** A share as a whole percentage of a total, "0%" when there is none. */
export const percent = (part: number, total: number) => `${total === 0 ? 0 : Math.round(100 * part / total)}%`;
