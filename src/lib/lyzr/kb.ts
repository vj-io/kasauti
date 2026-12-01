// The policy-qa knowledge base as the server sees it (lyzr/knowledge/*.md, the same files the
// setup script uploads). Server-only (reads files at runtime from the working directory, like the
// migrations). Used to let an answer quote numbers from the sources it cites, and nothing else.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type Kb = Record<string, string>; // file name -> text

let cache: Kb | null = null;

export function knowledge(): Kb {
  if (!cache) {
    const dir = join(process.cwd(), "lyzr/knowledge");
    cache = Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith(".md")).sort().map((f) => [f, readFileSync(join(dir, f), "utf8")]));
  }
  return cache;
}

/** Knowledge files a reply's citations point at: a Source URL listed in a file, or the file's name. */
export function citedFiles(citations: string[], kb: Kb): Set<string> {
  const out = new Set<string>();
  for (const c of citations)
    for (const [file, text] of Object.entries(kb)) if (c.includes(file) || (c.startsWith("http") && text.includes(c.replace(/[.,;)]+$/, "")))) out.add(file);
  return out;
}
