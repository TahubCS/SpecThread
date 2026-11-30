import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import styles from "@/components/help.module.css";
import { findArticle, HELP_ARTICLES } from "@/lib/help-articles";

/** Every article is known at build time, so each page is rendered once. Unknown addresses are not found. */
export function generateStaticParams() {
  return HELP_ARTICLES.map(article => ({ article: article.slug }));
}
export const dynamicParams = false;

export async function generateMetadata({ params }: PageProps<"/help/[article]">): Promise<Metadata> {
  return { title: findArticle((await params).article)?.title ?? "Help" };
}

/** One help article (US-36, ADR-079): its sections, then links to related articles and pages. */
export default async function HelpArticlePage({ params }: PageProps<"/help/[article]">) {
  const article = findArticle((await params).article);
  if (!article) notFound();
  return (
    <article className={`scaffold-page ${styles.article}`} aria-labelledby="article-title">
      <p><Link className={styles.back} href="/help">All help articles</Link></p>
      <header className="scaffold-heading">
        <h1 id="article-title">{article.title}</h1>
        <p>{article.summary}</p>
      </header>
      {article.sections.map(section => (
        <section key={section.heading} aria-label={section.heading}>
          <h2>{section.heading}</h2>
          {section.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
        </section>
      ))}
      {article.related.length > 0 && (
        <nav className={styles.related} aria-label="Related">
          <h2>Related</h2>
          <ul>{article.related.map(link => <li key={link.href}><Link href={link.href}>{link.label}</Link></li>)}</ul>
        </nav>
      )}
    </article>
  );
}
