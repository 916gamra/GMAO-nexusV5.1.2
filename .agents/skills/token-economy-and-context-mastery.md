---
name: token-economy-and-context-mastery
description: Minimizes LLM token consumption by 70%+ using AST/ripgrep surgical reads, minimal diff edits, zero boilerplate prose, and architectural index routing.
---

# Token Economy & Surgical Context Protocol

Every token is a finite engineering budget. Maximize signal-to-token density at every step.

## 1. Index-First Navigation (Never Blind-Scan)
- Always consult `DOCS_INDEX.md`, `ARCHITECTURE.md`, and `src/domain/**/index.ts` (or directory listings) BEFORE opening implementation files.
- Use targeted symbol searches (`rg "export (class|interface|type|function) <Name>" src/`) with line numbers (`-n`) instead of reading entire 600-line files.
- Read only exact line slices (`sed -n '45,110p' file.ts`) required to understand the contract and call sites.

## 2. Surgical Diffs Over Full-File Rewrites
- Apply minimal, targeted patches to changed functions/blocks only. NEVER regenerate untouched lines or reformat unrelated code.
- Extract shared types into concise contracts (`types.ts`) so dependent modules import a 10-line interface rather than pulling a 500-line service into context.

## 3. High-Density Code & Zero Prose Fluff
- Skip conversational filler, apologies, and obvious comments (`// increment i`). Write self-documenting identifier names and short JSDoc mathematical invariants only where non-obvious.
- Batch terminal verifications in a single compound command (`npm run typecheck:strict && npx vitest run <target-spec>`), and filter verbose CLI logs to errors only (`--silent` / `--reporter=dot`).
