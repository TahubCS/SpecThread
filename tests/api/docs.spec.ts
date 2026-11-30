import { expect, test } from "@playwright/test";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

// The handoff and decision files (ADR-076), checked without a browser.

const docs = path.resolve("docs");

async function markdownFiles(directory: string) {
  return (await readdir(directory, { withFileTypes: true })).filter(entry => entry.isFile() && entry.name.endsWith(".md")).map(entry => entry.name);
}

test("every ADR number is used once, and each decision file's name matches its title", async () => {
  const log = await readFile(path.join(docs, "DECISIONS.md"), "utf8");
  const numbers = [...log.matchAll(/^ADR-(\d{3}):/gm)].map(match => Number(match[1]));
  expect(numbers.length).toBeGreaterThan(0);
  // The log takes no new entries; later decisions are files (ADR-076).
  expect(numbers.filter(number => number > 75)).toEqual([]);

  for (const name of await markdownFiles(path.join(docs, "decisions"))) {
    const match = /^ADR-(\d{3})-[a-z0-9-]+\.md$/.exec(name);
    expect(match, `${name} is named ADR-NNN-<short-title>.md`).not.toBeNull();
    const firstLine = (await readFile(path.join(docs, "decisions", name), "utf8")).split("\n")[0];
    expect(firstLine, name).toMatch(new RegExp(`^ADR-${match![1]}: \\S`));
    numbers.push(Number(match![1]));
  }

  const repeated = numbers.filter((number, index) => numbers.indexOf(number) !== index);
  expect(repeated, "ADR numbers used more than once").toEqual([]);
});

test("the shared handoff holds no task entry, and each task's handoff has a title and a next step", async () => {
  const shared = await readFile(path.join(docs, "HANDOFF.md"), "utf8");
  // A task's handoff is its own file (ADR-076); the shared file keeps the project state.
  expect(shared).not.toMatch(/^## (Current|Previous) task/m);

  for (const name of await markdownFiles(path.join(docs, "handoff"))) {
    expect(name, `${name} is named YYYY-MM-DD-<branch>.md`).toMatch(/^\d{4}-\d{2}-\d{2}-[a-z0-9-]+\.md$/);
    const text = await readFile(path.join(docs, "handoff", name), "utf8");
    expect(text, name).toMatch(/^# \S/);
    expect(text, name).toMatch(/^- Next step: \S/m);
  }
});
