# Agora spike — THROWAWAY

Evidence for `docs/superpowers/specs/2026-11-25-agora-design.md` (2026-11-25).
Not product code. It seeds Part 1's two-browser suite.

    npm ci && npm run build
    KEEP=1 node diag6.mjs   # 13 caret cases + 100-cycle growth (KEEP=0 = y-tiptap 3.3.0 alone)
    KEEP=1 node diag7.mjs   # typing through a restructure, a real deletion, cost on a 63k-char chapter
    node run.mjs            # T1–T13: auth, latency, offline merge, per-writer undo, viewer, rights, restart

The scripts need `PLAYWRIGHT_CORE` (the Legion default path is inside them).
The diag*.json and results-*.json files are the recorded runs. diag5-*.json and
results-*.json are from before the y-tiptap 3.3.0 pin and were run under the
old /chorus path name.
`src/caretKeeper.ts` is the caret keeper; `src/positionMigrations.ts` is a copy
of the studio's.
