import { redirect } from "next/navigation";

/**
 * Members and invitations belong to the project's team (ADR-031, ADR-040), so this former
 * placeholder sends old links to the project's Settings page, which links to the team.
 */
export default async function Page({ params }: PageProps<"/projects/[projectId]/settings/invitations">) {
  const { projectId } = await params;
  redirect(`/projects/${encodeURIComponent(projectId)}/settings`);
}
