import { isUuid } from "./projects";

const actions = ["created", "renamed", "archived", "restored", "connected", "disconnected"] as const;

export type ProjectEvent = {
  id: string;
  action: (typeof actions)[number];
  actor: string;
  occurredAt: string;
  projectChange: { actorName: string; oldName: string | null; newName: string | null; repository: string | null };
};

const hasText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;

export function parseProjectEvent(value: unknown): ProjectEvent {
  const item = value as Record<string, unknown> | null;
  const change = item?.projectChange as Record<string, unknown> | null;
  const action = item?.action as ProjectEvent["action"];
  if (typeof item !== "object" || item === null || typeof item.id !== "string" || !isUuid(item.id) ||
      !actions.includes(action) || !hasText(item.actor) || typeof item.occurredAt !== "string" ||
      Number.isNaN(Date.parse(item.occurredAt)) || !change || typeof change !== "object" || typeof change.actorName !== "string") {
    throw new Error("The API returned an unexpected project change record.");
  }
  const { oldName, newName, repository } = change;
  if ((action === "renamed" ? !hasText(oldName) || !hasText(newName) || oldName === newName : oldName !== null || newName !== null) ||
      (action === "connected" || action === "disconnected" ? !hasText(repository) : repository !== null)) {
    throw new Error("The API returned an unexpected project change record.");
  }
  return {
    id: item.id, action, actor: item.actor, occurredAt: item.occurredAt,
    projectChange: { actorName: change.actorName, oldName: oldName as string | null,
      newName: newName as string | null, repository: repository as string | null },
  };
}

export function parseProjectEvents(value: unknown): ProjectEvent[] {
  if (!Array.isArray(value)) throw new Error("The API returned an unexpected project change record.");
  return value.map(parseProjectEvent);
}

export function projectEventText({ action, projectChange: { oldName, newName, repository } }: ProjectEvent): string {
  switch (action) {
    case "created": return "Created the project";
    case "renamed": return `Renamed the project from “${oldName}” to “${newName}”`;
    case "archived": return "Archived the project";
    case "restored": return "Restored the project";
    case "connected": return `Connected the repository ${repository}`;
    case "disconnected": return `Disconnected the repository ${repository}`;
  }
}
