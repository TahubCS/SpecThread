"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { searchArticles, type HelpArticle } from "@/lib/help-articles";
import styles from "./help.module.css";

/** The Help article list with a search box that filters by title and summary as you type (US-36). */
export function HelpIndex({ articles }: { articles: Pick<HelpArticle, "slug" | "title" | "summary">[] }) {
  const [query, setQuery] = useState("");
  const shown = searchArticles(query, articles as HelpArticle[]);
  return (
    <>
      <div className="field">
        <label htmlFor="help-search">Search help</label>
        <input id="help-search" type="search" value={query} onChange={event => setQuery(event.target.value)}
          placeholder="For example: release, roles, criteria" autoComplete="off" />
      </div>
      <p className="muted" role="status">{shown.length === articles.length ? `${articles.length} articles` : `${shown.length} of ${articles.length} articles`}</p>
      {shown.length === 0
        ? <p className="notice">No articles match &ldquo;{query.trim()}&rdquo;. Try fewer or different words.</p>
        : (
          <ul className={styles.list} aria-label="Help articles">
            {shown.map(article => (
              <li key={article.slug}>
                <Link className={styles.card} href={`/help/${article.slug}`}>
                  <span>
                    <strong>{article.title}</strong>
                    <span>{article.summary}</span>
                  </span>
                  <ChevronRight size={16} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
    </>
  );
}
