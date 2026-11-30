import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/app/welcome/getting-started.module.css";
import { CheckCircle2, Circle, CircleHelp } from "lucide-react";
import { loadSetup } from "@/lib/getting-started-data";
import { progressText, setupSteps, type SetupStep } from "@/lib/getting-started";

export const metadata: Metadata = { title: "Welcome" };

function StepStatus({ done }: { done: SetupStep["done"] }) {
  if (done === true) return <span className={`badge ${styles.done}`}><CheckCircle2 size={14} aria-hidden="true" />Done</span>;
  if (done === null) return <span className="badge"><CircleHelp size={14} aria-hidden="true" />Couldn&apos;t be checked</span>;
  return <span className="badge"><Circle size={14} aria-hidden="true" />Not done</span>;
}

/**
 * The getting-started checklist (US-44, ADR-074). Each step is worked out from the user's current
 * teams, projects, repositories, and requirements, and links to where it is done. Nothing is stored.
 */
export default async function WelcomePage() {
  const { teams, projects, requirements } = await loadSetup("/welcome");
  const readable = projects.filter(project => project.repository !== "unreadable");
  const connected = readable.filter(project => project.repository !== null).length;
  const steps = setupSteps({
    teams: teams.length,
    projects: projects.length,
    connected: connected === 0 && readable.length < projects.length ? null : connected,
    requirements,
    firstProjectId: projects.find(project => project.teamRole !== "reviewer" && project.teamRole !== "observer")?.id ?? null,
  });
  const finished = steps.every(step => step.done === true);
  return (
    <div className="scaffold-page account-page">
      <header className="scaffold-heading">
        <h1>Welcome to SpecThread</h1>
        <p>Set up a project so each requirement can be traced to the work that implements it.</p>
      </header>
      <section className="panel stack" aria-labelledby="checklist-heading">
        <h2 id="checklist-heading">Getting started</h2>
        <p className="muted" role="status">{progressText(steps)}</p>
        <ol className="method-list" aria-label="Getting started steps">
          {steps.map(step => (
            <li key={step.key}>
              <span className={styles.step}>
                <strong>{step.title}</strong>
                <span className="muted">{step.text}</span>
                <StepStatus done={step.done} />
              </span>
              <Link className={styles.link} href={step.href}>{step.action}</Link>
            </li>
          ))}
        </ol>
        {finished && <p>You&apos;re set up. <Link className={styles.link} href="/dashboard">Go to your dashboard</Link> or open <Link className={styles.link} href="/help">Help</Link> for the next steps.</p>}
      </section>
    </div>
  );
}
