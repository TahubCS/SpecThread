import { expect, test } from "@playwright/test";
import {
  parseInvitation, parseInvitationPreview, parseInvitations, parseIssuedInvitation,
} from "../../app/web/src/lib/invitation-types";
import { parseNotificationSettings } from "../../app/web/src/lib/notification-settings";

// API responses are untrusted at the web app's boundary (AGENTS.md): these parsers accept only the
// documented shapes (docs/API.md), without a browser.

const id = "0b6f6f43-6a36-4b8e-9d5e-2f8c9a1b2c3d";
const teamId = "1c7a7a54-7b47-4c9f-8e6f-3a9d0b2c3d4e";
const invitation = {
  id, teamId, email: "robert@example.invalid", role: "reviewer", inviterName: "Danielle Lead",
  createdAt: "2026-11-01T10:00:00Z", issuedAt: "2026-11-01T10:00:00Z", expiresAt: "2026-11-08T10:00:00Z", status: "pending",
};

test("invitations are accepted only in the documented shape", () => {
  expect(parseInvitation(invitation)).toEqual(invitation);
  expect(parseInvitations([invitation])).toEqual([invitation]);
  for (const value of [null, [], "x", { ...invitation, id: "not-a-uuid" }, { ...invitation, teamId: "t1" }, { ...invitation, email: "" },
    { ...invitation, role: "owner" }, { ...invitation, role: "boss" }, { ...invitation, expiresAt: "soon" }, { ...invitation, status: "maybe" },
    { ...invitation, createdAt: 5 }, { ...invitation, issuedAt: "later" }]) {
    expect(() => parseInvitation(value), JSON.stringify(value)).toThrow("Invalid invitation response.");
  }
  expect(() => parseInvitations({})).toThrow("Invalid invitations response.");
});

test("an invitation preview needs its team's name, and an issued one a 64-character token and pending status", () => {
  const preview = {
    teamId, teamName: "Acme", inviterName: "Danielle Lead", email: "robert@example.invalid", role: "reviewer",
    expiresAt: "2026-11-08T10:00:00Z", status: "pending",
  };
  expect(parseInvitationPreview(preview)).toEqual(preview);
  expect(() => parseInvitationPreview({ ...preview, teamName: "" })).toThrow("Invalid invitation response.");

  const token = "a".repeat(64);
  expect(parseIssuedInvitation({ invitation, token, teamName: "Acme" })).toEqual({ invitation, token, teamName: "Acme" });
  for (const value of [{ invitation, token: "a".repeat(63), teamName: "Acme" }, { invitation, token: "g".repeat(64), teamName: "Acme" },
    { invitation, token, teamName: "" }, { invitation: { ...invitation, status: "accepted" }, token, teamName: "Acme" }]) {
    expect(() => parseIssuedInvitation(value), JSON.stringify(value)).toThrow("Invalid issued invitation response.");
  }
});

test("notification settings are accepted only in the documented shape", () => {
  expect(parseNotificationSettings({ commentEmails: true, updatedAt: null })).toEqual({ commentEmails: true, updatedAt: null });
  expect(parseNotificationSettings({ commentEmails: false, updatedAt: "2026-11-30T10:00:00Z", extra: 1 }))
    .toEqual({ commentEmails: false, updatedAt: "2026-11-30T10:00:00Z" });
  for (const value of [null, {}, { commentEmails: "yes", updatedAt: null }, { commentEmails: true }, { commentEmails: true, updatedAt: "soon" }]) {
    expect(() => parseNotificationSettings(value), JSON.stringify(value)).toThrow("unexpected notification settings");
  }
});
