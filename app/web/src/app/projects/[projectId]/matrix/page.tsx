import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Check, Minus, X } from "lucide-react";
import { listMilestones, listRequirements, requireProject } from "@/lib/project-data";
import { EVIDENCE_PARTS } from "@/lib/projects";
import { MATRIX_CELL_TEXT, MATRIX_PART_HEADINGS, traceabilityMatrix, type MatrixCell } from "@/lib/traceability";
import styles from "./matrix.module.css";

export const metadata: Metadata = { title: "Traceability matrix" };

function Cell({ value }: { value: MatrixCell }) {
  const Icon = value === "met" ? Check : value === "missing" ? X : Minus;
  return (
    <span className={`${styles.cell} ${styles[value]}`}>
      <Icon size={14} aria-hidden="true" /> {MATRIX_CELL_TEXT[value]}
    </span>
  );
}

/**
 * One table for a project's active requirements (US-49): a row each, with its milestone, criteria
 * version, each part of the Evidence complete rule met or missing (ADR-057), Evidence complete,
 * and the latest decision. It can be limited to one milestone with `?milestone=`. Every member
 * reads it; it changes nothing.
 */
export default async function Page({ params, searchParams }: PageProps<"/projects/[projectId]/matrix">) {
  const { projectId } = await params;
  const query = await searchParams;
  const milestone = typeof query.milestone === "string" ? query.milestone.trim() : "";
  const [project, requirements, milestones] = await Promise.all([
    requireProject(projectId), listRequirements(projectId, false, milestone), listMilestones(projectId),
  ]);
  const base = `/projects/${project.id}`;
  const rows = traceabilityMatrix(requirements);
  const options = milestone && !milestones.includes(milestone) ? [...milestones, milestone] : milestones;

  return (
    <article className="project-page" aria-labelledby="page-title">
      <Link className="back-link" href={base}><ArrowLeft size={15} aria-hidden="true" /> {project.name}</Link>
      <header className="project-page-heading">
        <h1 id="page-title">Traceability matrix</h1>
      </header>
      <p className="requirement-meta">
        Each active requirement against every part of the Evidence complete rule and its latest decision.
      </p>
      {options.length > 0 && (
        <form className={`requirement-filter ${styles.filter}`} action={`${base}/matrix`} method="get" aria-label="Filter the matrix">
          <label htmlFor="milestone-filter">Milestone or sprint</label>
          <select id="milestone-filter" name="milestone" defaultValue={milestone}>
            <option value="">All requirements</option>
            {options.map(label => <option key={label} value={label}>{label}</option>)}
          </select>
          <button className="button secondary" type="submit">Filter</button>
        </form>
      )}
      {rows.length === 0 ? (
        <p className="empty">{milestone ? `No requirements in ${milestone}.` : "This project has no requirements yet."}</p>
      ) : (
        <div className={styles.frame} tabIndex={0} role="region" aria-labelledby="matrix-caption">
          <table className={styles.matrix}>
            <caption id="matrix-caption">
              {milestone ? `${milestone}: ` : ""}{rows.length === 1 ? "1 requirement" : `${rows.length} requirements`}
            </caption>
            <thead>
              <tr>
                <th scope="col">Requirement</th>
                <th scope="col">Milestone</th>
                <th scope="col">Criteria</th>
                {EVIDENCE_PARTS.map(part => <th key={part} scope="col">{MATRIX_PART_HEADINGS[part]}</th>)}
                <th scope="col">Evidence complete</th>
                <th scope="col">Decision</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ requirement, parts, complete, decision }) => (
                <tr key={requirement.id}>
                  <th scope="row"><Link href={`${base}/requirements/${requirement.id}`}>{requirement.title}</Link></th>
                  <td>{requirement.milestone ?? "None"}</td>
                  <td>{requirement.criteriaVersion === null ? "Not available" : `Version ${requirement.criteriaVersion}`}</td>
                  {EVIDENCE_PARTS.map(part => <td key={part}><Cell value={parts[part]} /></td>)}
                  <td><Cell value={complete} /></td>
                  <td>{decision.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}
