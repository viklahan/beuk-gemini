# Agora — how it lands on beuk.studio

Status: **APPROVED by V, 2026-11-27** ("Approved, get Agora going"); proposed 2026-11-26. Step 1 (the keystroke rescue) started 2026-11-27. Sources: the spec
(`2026-11-25-agora-design.md`, revised 2026-11-26), the keystroke-rescue design
(`2026-11-26-agora-keystroke-rescue-design.md`), the 0B plan (`../plans/2026-11-26-agora-part-0b-model.md`),
CLAUDE.md and the bench memory notes.

The rule for every step: its own branch and PR, for V's merge; deploys are V's; each step leaves prod
working and safe if nothing after it ever ships. Sizes are relative (small / medium / large), no hours.

## Where things stand

- **0A, the caret keeper**, is merged on origin/main (PR #62, b5c966d), with one accepted known red in
  `E2E_ONLY=caret`. Whether rocket (prod) runs b5c966d: not checked.
- **The keystroke rescue** has a design and a passing throwaway spike (jsdom); no product code.
- **0B** has a plan, refreshed against b5c966d today; not started.
- **Part 1** has a design; nothing on prod supports it yet (no tables, no WebSocket route, no Hocuspocus).

## The sequence

### 1. The keystroke rescue, the writer's half (spec Part 0, item 9)

- **Writers get:** in two tabs of one book today (and in a circle later), a letter typed at the very moment the
  other tab joins the paragraph, makes it a heading, or splits it is kept, in its place, and the next letters
  follow it. The CHANGELOG's "One case remains" line can go, and 0A's accepted known red turns green.
- **Main risk:** putting back something that should stay gone. The design only puts back the writer's own
  letters, only when the change's own bytes prove the other side never had them, and only where the words
  around them stand; the spike's deliberate-deletion controls stay deleted.
- **On prod first:** nothing (studio only, no server, no dependency).
- **Tested by:** the spike's cases as unit tests (join, heading, split, server writes, offline catch-up, both
  writers at once, the three controls, the limit cases stated as limits); `E2E_ONLY=caret` fully green in
  Chromium (two real tabs); 0A's upgrade-gate files; the whole studio suite once; one heavy run at a time.
- **Size:** medium.
- Lands on today's relay (`store.ts:191`); 0B then moves it onto its one remote-apply function (0B revision 7).

### 2. 0B, a merge-safe book and the device migration (spec Part 0, items 1–7)

- **Writers get:** two tabs on one device changing one book at once keep both changes: settings, Covenant
  entries, notes, research, pictures, History. (Two devices still meet through the cloud save's own
  three-way conflict, which 0B does not change.) Every device book moves once to the
  new model, checked word for word; if the check fails nothing changes and the writer is told.
- **Main risk:** the migration of every writer's device books. The plan migrates into a new generation and
  compares the two exports exactly, keeps the old one on any difference, and refuses to run beside an older
  tab. Second risk: opening time with one document per chapter (the plan's bound: at most twice main's).
- **On prod first:** nothing on the server (no tables, no dependencies). V's private manuscript as a
  `BEUK_BOOK_CORPUS` directory for Tasks 3 and 11 (V provides it).
- **Tested by:** the plan's gates: server `npm run test:bench`; the whole studio suite in one pass (15–25 min,
  detached, its status line capturing the exit code first); `studio/e2e/book.mjs` whole, `model3` included;
  the page self-checks (Task 6 touches `client/index.html`), against
  `tools/page-selfchecks/known-not-passing.json`; a word-level diff of a real book's backup against the
  previous build. One heavy run at a time on the 16 GB Legion, by the suite lock.
- **Size:** large (the plan has 12 tasks).

### 3. Undo and twin rebuilds keep everyone's words (new, from the rescue spike)

- **Writers get:** two exposures found today, both reachable with two tabs on today's main (DERIVED; seen in
  jsdom): an undo of "make this a heading" no longer deletes what the other tab typed in that heading since;
  two tabs that make the same paragraph a heading at once no longer get it twice.
- **Main risk:** the undo rule writes inside the undoing tab's own undo transaction (Beuk's
  `wrapUndoInTransaction`, which today wraps only after a record attempt), close to the Yjs UndoManager bug 0A
  found (yjs#823). The twin rule has no design yet.
- **On prod first:** nothing.
- **Tested by:** jsdom pairs first (both cases are already reproduced in the spike), then two real tabs;
  `test/insert.test.ts`, `undo-storm`, `undo-caret` and the caret suites (0A's gate) on every change.
- **Size:** medium, after a short design pass for the twin rule.

### 4. Part 1, the server, behind a flag that is off

- **Writers get:** nothing visible yet. The server can hold an Agora book, but no studio shows it.
- **Contents:** the four tables, classified first (`BACKUP_TABLES`, account deletion); Hocuspocus 4.8.0 on
  `/agora` sharing Express's port, the Origin check, cookie auth through `sessionUser`, roles, the paid-member
  check (owner and every member `subscribed` or `grace`), limits; storage and the JSON mirror;
  `openDirectConnection` for the MCP, Aris and restore (three-way, against the copy read); **the server half of
  the keystroke rescue**; the minimum-build refusal. `engines` moves to `>=22`.
- **Main risk:** the WebSocket path on prod, and an outside writer's change applied wrongly to a live book.
- **On prod first:** **WebSockets through the Cloudflare tunnel and Caddy** (`handle /agora*`) checked by V on
  the box (not verified; Cloudflare's idle timeout for a tunnelled WebSocket and Hocuspocus's keep-alive are not
  checked either). Prod's Node is 24 per the spec (not re-checked). The restore and off-site drills with an
  Agora book on the Legion first.
- **Tested by:** Hocuspocus in-process against PGlite (`node:test`), the guards, the restore / off-site /
  account-deletion drills, the rescue's server cases in both orders of arrival; `test:bench`.
- **Size:** large.

### 5. Part 1, the studio, behind the flag, paid members only

- **Writers get:** "Start a circle…" on a shelf book; invites by email; co-authors and viewers; the sync line
  ("In the circle", "Saved to the circle"); who is in which chapter, carets with names, the tint; offline
  writing that merges on reconnect; removal with V's warnings.
- **Flag:** on for an account allowlist first (V's own accounts and one invited paid co-author), then for every
  paid member. Both ends must be paid (V's answer 1), checked on the server at start, at accept and on every
  connection.
- **Main risk:** a writer's words lost or doubled between two people; the conversion of a shelf book
  (forced save first; solo edits never merged blindly).
- **On prod first:** step 4 deployed and its WebSocket check passed; **the USPTO check on AGORA** (Classes 9 and
  42) before the flag opens beyond V's own accounts; **the ãgØra assets** in the repo (V's
  `agora-logo-agora.webp`, `agora-hero-greek-writers.webp`) and the typefaces picked (not picked yet;
  terracotta not locked) for the invite email, the landing page and the badge; the invite template beside
  `src/email/invite.ts`; the invite landing page in the l10n ledger.
- **Tested by:** the two-writer real-browser suite grown from the spike (focus waited for), with the
  rescue's cases through the real server, the reconnect order, server restart, two settings at once, a
  picture added during a sweep, an undo after the other writer typed (the Yjs bug), removal and its notices;
  `tools/sim` co-author personas; the page self-checks; V pressing every new control in the real studio.
- **Size:** large.

### 6. Parts 2–5, each after its own design pass

| Part | Writers get | Main risk | Size |
|---|---|---|---|
| 2 Suggestions | track changes, accept or reject one or all; an Editor role that can only suggest | a suggestion that changes the text when only marked, or loses it on reject | large |
| 3 Conversations | comments between collaborators, @mentions by email, assign, resolve; export waits while one is open | anchors lost when text is rebuilt (the same rebuild problem the keeper solved) | large |
| 4 Who wrote what | author colours that outlive a departure; History that names who changed what | attribution by client id: letters the server's rescue put back would read as the server's unless carried | medium |
| 5 Stages and rights | draft → edits → proof with sign-offs; per-chapter rights on the live book | rights enforced per chapter document on the server, never only in the studio | large |

Each behind the same flag, for paid members; each tested as Part 1 is.

## Decisions only V can make

1. **Order of the first two steps.** The rescue before 0B (it closes a loss on today's main, is smaller, and
   makes 0B's e2e gate fully green), or 0B first as the spec lists them. My recommendation: the rescue first.
2. **A paragraph deleted while you typed in it** (the rescue's open questions 1 and 2): put your letters back as
   their own paragraph where it stood, or let them go; and say so to the writer when letters could not be put
   back. My recommendation: put them back, and say so once, quietly, with the exact count.
3. **Step 3 as a gate.** Hold Part 1 back until an undo of a rebuild and two rebuilds of one paragraph keep
   everyone's words, or ship Part 1 with them as stated known risks. My recommendation: a gate; with two
   people instead of two tabs they become everyday events.
4. **Who gets Part 1 first.** An allowlist (your accounts and one paid co-author), then every paid member; and
   viewers pay too (the spec's reading of your answer 1). My recommendation: the allowlist for at least one
   real book's worth of writing, and viewers pay as written unless you want them free.
5. **0B's migration departure.** Migrate each device book into a new generation with a word-for-word check,
   instead of the spec's "one transaction per book" (the plan's two reasons: chapters become separate
   documents, and an older tab can never write into a half-migrated book). My recommendation: approve it.
