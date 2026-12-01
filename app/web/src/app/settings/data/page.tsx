import type { Metadata } from "next";
import { DownloadButton } from "./download-button";

export const metadata: Metadata = { title: "Your data", robots: { index: false, follow: false } };

export default function PersonalDataPage() {
  return (
    <div className="scaffold-page account-page">
      <header className="scaffold-heading">
        <h1>Your data</h1>
        <p>See what SpecThread stores about you and download a copy of your personal data.</p>
      </header>
      <section className="panel stack" aria-labelledby="personal-data-heading">
        <h2 id="personal-data-heading">What SpecThread stores</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>Your name, email address, and account dates</li>
          <li>Your linked sign-in methods and active sessions</li>
          <li>The teams you belong to and your role on each</li>
          <li>Your personal, accessibility, and notification preferences</li>
          <li>Comments you wrote and decisions you recorded</li>
        </ul>
        <p className="muted">Your download includes sign-in method names and excludes session details and credentials.</p>
        <DownloadButton />
      </section>
      <section className="panel stack" aria-labelledby="account-deletion-heading">
        <h2 id="account-deletion-heading">Account deletion</h2>
        <p>Account deletion is currently unavailable.</p>
      </section>
    </div>
  );
}
