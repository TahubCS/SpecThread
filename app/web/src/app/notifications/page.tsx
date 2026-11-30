import { permanentRedirect } from "next/navigation";

/** There is no in-app inbox (ADR-059, ADR-080): the old Inbox address opens Notification settings. */
export default function Page() {
  permanentRedirect("/settings/notifications");
}
