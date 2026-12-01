import { redirect } from "next/navigation";
import { getTeam } from "@/lib/teams";

/**
 * Team activity was reserved for a later Teams slice that the Inbox (US-50, ADR-084) covers: it
 * lists the changes other people make across the user's projects. Members are sent there; the team
 * lookup keeps non-members on the not-found page, as the other team pages do.
 */
export default async function Page({ params }: PageProps<"/teams/[teamId]/activity">) {
  await getTeam((await params).teamId);
  redirect("/notifications");
}
