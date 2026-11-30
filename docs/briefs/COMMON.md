# Rules for every Kasauti build worker

You are one of six parallel workers building the Kasauti prototype. You cannot ask questions while you run: decide per the spec, and record every judgement call under **Decisions** in your final report.

## Start
1. `cd` into your worktree (given in your prompt) and run `git rev-parse HEAD`. It must print `993285b2917a1249fd01bf596413ba9a87f1d3a4`. If it does not, stop and report both hashes.
2. Run `git status --short`; it must be empty. Files you did not create appearing later → stop and report at once.
3. Read, in full: `docs/ARCHITECTURE.md` (your section in §3, plus §1, §5, §6), `src/lib/types.ts`, `docs/PRD.md` sections relevant to you. This is Next.js 16.4 with `cacheComponents: true`: read the relevant guide in `node_modules/next/dist/docs/` before using any Next API (route handlers, `connection()`, metadata, fonts, client/server boundaries).

## While working
- Edit only your owned paths (ARCHITECTURE §3). Anything else that needs a change: report it, do not edit. Read-only shared files: `src/lib/types.ts`, `src/app/globals.css`, `src/components/ui.tsx`, `src/lib/i18n/index.ts`, `package.json`, `pnpm-lock.yaml`, configs.
- Do not add dependencies. Everything listed in package.json is installed.
- Logic modules are test-first: write the vitest test, run it red, then implement. Keep the red run's one-line failure in your report.
- Commit early and after each working unit, staging explicit paths only (`git add path/a path/b`). Never `git add -A`, `git add .`, `git commit -a`, `git stash`, `git push`, `git checkout` of other branches, or `git worktree` commands. Commit messages end with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Dev server only on your assigned port (ARCHITECTURE §6), started in the background and stopped before you finish. Never use the user's Chrome or the desktop browser pane. Screenshots: write a small Playwright script and run it with `PLAYWRIGHT_BROWSERS_PATH=~/.cache/brag-scaled/ms-playwright ~/.claude/brag-scaled-venv/bin/python <script>`; never run `playwright install`. Capture at 360x780 and 412x915 and look at every screenshot you take.
- Scratch files only under `/private/tmp/claude-501/-Users-mac-Documents-Projects-Tech4bharat/cb049f11-e8df-472c-9a98-ffdf9cb6bb3f/scratchpad/<your-worker-id>/` (create it with `mkdir`, no `-p` on the leaf).
- Do not write to `~/.claude/skill-observations/`; put anything worth logging under **Observations** in your report.
- Prefer a working, tested core over breadth. If time runs short, finish and commit what works, and list what is left.

## Finish
1. In your worktree: `pnpm typecheck && pnpm lint && pnpm test` must pass (UI and server workers also `pnpm build`). Paste the summary lines.
2. Stop every background process you started (dev servers, watchers); say so.
3. `git status --short` clean; `git log --oneline 993285b..HEAD` listed in the report.
4. Your final message is the report, in this order: **Summary** (3–5 lines), **Commits**, **Files**, **Tests** (counts + red-run lines), **Interfaces delivered** (exact exported names and signatures other workers call), **Stubs** (any temporary stub, where, why), **Decisions**, **Open issues / not done**, **Changes needed outside my paths**, **Observations**.
