# Agora Round 5 — Hardening, Reviewer Critique & Live Presence

Harden Agora's real-time synchronization and authorization edges across six targeted fixes, then deliver Live Critique & Co-Author Presence end to end: a read-only Reviewer role with server-validated margin comments and `@mentions`, a dedicated Studio Feedback panel, one-click Jump to writer and Follow mode, and Circle Checkpoints backed by mandatory pre-restore safety checkpoints.

## User Review & Critical Decisions

> [!IMPORTANT]
> Your Phase 1 choices are locked into this plan and will be built in two strict phases: **Hardening Fixes 1–6 first**, followed by **Live Critique & Co-Author Presence**, with red-before-green test verification for every fix and security invariant.

- **Confirmed Scope**: Full Round 5 brief — all six hardening fixes plus all four parts of Live Critique & Co-Author Presence.
- **Confirmed Shared Book Loading**: Restore the standard manuscripts endpoint strictly to owner-only access and introduce a dedicated, member-scoped Agora book-read endpoint that checks active circle membership and hydrates pictures from the owner's store.
- **Confirmed Feedback Panel Layout**: A dedicated Studio **Feedback** margin panel with **This chapter** and **Whole book** tabs for margin comments, `@mentions`, reply threads, and resolve/delete controls.
- **Confirmed Security Boundaries**:
  - Every comment mutation (create, reply, edit, resolve/unresolve, delete) goes through server-validated REST endpoints for **all roles** (owner, co-author, and reviewer alike) so the browser never stamps author identity directly into Yjs.
  - Every owner-confirmed checkpoint restore automatically captures a restorable `pre_restore` safety checkpoint of live documents before overwriting anything.
  - All new UI strings are authored in English first, regenerated across packs, and recorded as `UNSIGNED` for the remaining 14 languages pending sign-off.

---

## 1. Overview & Core Concept

- **What It Does**:
  1. **Phase A — Agora Hardening (Fixes 1–6)**:
     - Closes the role-change and in-flight authorization race so demoting a co-author to viewer immediately invalidates cached book auth and rejects stale in-flight auth results via a per-book membership generation counter.
     - Closes active Agora WebSockets immediately when a user signs out, changes or resets their password, or deletes their account so no further chapters can open on an ended session.
     - Eliminates false queue-limit disconnects (`4408`) when reconnecting large books (300+ chapters with unsynced edits) while preserving strict flood protection against unauthenticated abuse.
     - Removes unnecessary full-document encoding on every normal edit, probes near-cap writes on a disposable document before mutating live state (never destroying an in-use live document), and updates size-limit copy to refer accurately to both chapters and book sections/metadata.
     - Treats `navigator.onLine` strictly as a hint so a false-negative browser offline flag never blocks connecting to a reachable server.
     - Reverts shared-read changes on the owner-only manuscripts endpoint and routes shared Agora book loads through a dedicated Agora read endpoint.
  2. **Phase B — Live Critique & Co-Author Presence**:
     - Activates the **Reviewer** circle role (read-only on prose over WebSocket, full commenting rights via server-validated REST API).
     - Adds attributed margin comments with `@mention` autocomplete (bounded strictly to active circle members), threaded replies, resolve/unresolve states, and jump-to-passage highlighting inside a dedicated **Feedback** panel with **This chapter** and **Whole book** tabs — while guaranteeing comments never leak into EPUB, Print PDF, Word DOCX, or preview exports.
     - Adds **Jump to writer** (click any active peer to navigate straight to their chapter and caret) and local-only **Follow mode** (tracks a peer's chapter switches and scroll position without broadcasting or locking, auto-stopping on manual scroll or edit).
     - Elevates **Circle Checkpoints** with named saves, author/timestamp history, preview, and owner-only confirmed in-place restore guarded by a mandatory automatic `pre_restore` safety checkpoint.
- **Target Audience / Persona**: Novelists, co-authors, developmental editors, and beta reviewers collaborating live inside a Beuk Studio writing circle.
- **Key Value**: Writers get rock-solid authorization and large-book reliability paired with calm, manuscript-native editorial critique and effortless live co-author navigation—without ever cluttering the page or risking published exports.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Opening a Shared Circle Book (Co-Author, Reviewer, or Viewer)**:
   - Member opens an Agora book from the shelf or invite link. Studio loads the manuscript through the dedicated Agora book-read endpoint (which checks active circle membership and hydrates owner pictures), joins the spine over WebSocket first to establish book authorization, and then syncs chapters cleanly even on 300-chapter drafts.
2. **Critiquing with Margin Comments & `@mentions`**:
   - Owner, co-author, or reviewer highlights a passage (or places the caret) and clicks **Comment** (or opens the **Feedback** margin panel).
   - Typing `@` opens a calm, keyboard-navigable autocomplete popover listing only active circle members.
   - Submitting sends the comment to the server-validated Agora comment endpoint, which stamps the sender's verified session identity, validates role and mention bounds, writes into the live spine note map, and broadcasts live to every connected reader in the circle.
   - Reviewers see prose as read-only (typing is blocked with a quiet reviewer notice), while commenting, replying, and editing/deleting their own notes remain active. Viewers see comments read-only with no composer.
   - Writers switch between **This chapter** and **Whole book** tabs in the Feedback panel, filter by Open / Resolved, click any comment card to jump directly to its chapter and highlighted passage, reply in-thread, or resolve.
3. **Jumping to & Following a Co-Author**:
   - In the presence strip or Circle drawer, clicking an active peer's name triggers **Jump to writer**, switching to their chapter and scrolling smoothly to their remote caret.
   - Toggling **Follow** on a peer enters local Follow mode: a quiet unboxed indicator (`Following Mara · Stop`) appears in the Studio header bar, and the viewport tracks Mara across chapters and paragraphs. The moment the follower scrolls manually or edits text, Follow mode disengages silently.
4. **Creating & Safely Restoring a Circle Checkpoint**:
   - Inside the Circle drawer's **Checkpoints** section, members create named checkpoints (e.g., `"Before Act II trim"`), browse checkpoints with creator name, timestamp, and automatic `pre_restore` markers, and preview contents.
   - When the owner confirms an in-place restore, the server first saves an automatic `pre_restore` checkpoint of the live manuscript, applies the chosen checkpoint across live documents, broadcasts updates to all connected browsers, and surfaces the newly created `pre_restore` checkpoint at the top of the list so the restore is immediately reversible.

### Visual Identity & Theme

- **Aesthetic Direction**: Calm editorial studio—quiet, archival literary craft that keeps the writer's prose primary and treats collaboration chrome as restrained marginalia.
- **Color Palette & Mood**:
  - **Olive & Cream Badge Boundary**: Agora's signature Olive & Cream (`#45450C`, `#F9F1DD`, `#2B2B1E`) stays strictly on the Agora circle badge and mode strip.
  - **Paper & Candlelight Studio Surface**: The Feedback panel, comment cards, `@mention` popover, Follow indicator, and Checkpoints list inherit Beuk's live Paper and Candlelight theme tokens (`--panel`, `--panel-2`, `--ink`, `--muted`, `--line`, `--accent-soft`, and the peer palette `--ol-c0` through `--ol-c7`), ensuring native light/dark parity.
- **Typography & Hierarchy**:
  - Preserves Studio's editorial serif for quoted manuscript excerpts inside comment cards alongside clean UI sans-serif for author attribution, replies, and timestamps.
  - Uses `font-variant-numeric: tabular-nums` on comment counts, chapter badges, and checkpoint timestamps so lists stay rhythmically aligned.
- **Component Styling & Layout**:
  - **Zero-Pill Discipline**: Metadata (author name, role label, relative timestamp, open/resolved count, `"Following [Name]"`) is rendered as crisp unboxed inline typography separated by middle dots (`·`), avoiding pill capsules or badge clutter.
  - **Clean Surface Separation**: Single-elevation comment and checkpoint cards separated by subtle 1px hairline borders (`--line`) and generous whitespace—no heavy drop shadows and no thick colored left accent bars.
  - **Segmented Tabs**: Clean hairline-underlined **This chapter** / **Whole book** tab switcher at the top of the Feedback panel.
  - **Full RTL & Logical Properties**: All panel spacing, borders, and alignment use logical CSS properties (`margin-inline`, `padding-inline`, `border-inline-start`) so all 15 supported languages render naturally.

### Interactive Feedback & Motion

- **Optimistic Clarity without Lies**: Comment submission shows a subtle inline saving state until the server confirms persistence (never spoofing author attribution locally); sync status continues to report `"Saved to the circle"` only after server storage confirmation.
- **Quiet State Transitions**: Smooth passage scroll-into-view with a brief warm `--accent-soft` flash on the anchored quote when clicking a comment card; gentle fade transitions when Follow mode engages or auto-disengages on manual scroll.
- **Clear Empty & Error States**: Dedicated empty states for chapters with no open notes, clear inline validation when a comment exceeds the length cap, and an immediate calm error notice if a member's role was demoted before submitting.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Server-Validated REST Endpoints for All Comment Mutations (All Roles)**
  - *Chosen Approach*: Owners, co-authors, and reviewers all submit comment creates, replies, edits, resolve toggles, and deletes through dedicated server REST endpoints. The server verifies live membership and role from the database, stamps `authorId` and `authorName` from the authenticated session, validates bounds and `@mentions`, and writes into the live spine Yjs document via direct connection.
  - *Why*: Eliminates client-side author spoofing (even by a co-author with Yjs write access), immediately honors reviewer→viewer demotions, keeps Reviewer WebSockets strictly read-only, and still delivers real-time live updates over the existing WebSocket broadcast.
  - *Alternatives Considered*: Allowing co-authors to write comments directly into Yjs while routing only reviewers through REST was rejected because a co-author could forge another member's `authorId`/`authorName` on the wire.

- **Decision 2: Store Attributed Comments Inside Existing Section Note Maps (Zero New DB Tables)**
  - *Chosen Approach*: Extend the existing per-note CRDT comment objects (`~c:<id>` entries on each section map in the spine document) with optional `authorId`, `authorName`, and `mentions` fields.
  - *Why*: Preserves 100% backward compatibility with solo Beuk and older comments lacking those fields, requires zero new database tables or backup/privacy schema migrations, syncs instantly to all connected clients via Yjs, survives chapter split/merge re-anchoring, and stays completely outside the prose tree so EPUB, Print PDF, Word DOCX, and preview exports remain untouched.
  - *Alternatives Considered*: Creating a separate SQL `agora_comments` table was rejected because it would split solo vs. Agora comment lifecycles, break chapter split/merge re-anchoring, and add new backup/export table maintenance.

- **Decision 3: Membership Generation Counter + Immediate Cache Eviction**
  - *Chosen Approach*: Maintain a monotonic per-book (and member) membership generation counter inside the Agora hub, bumped on every role change or member removal alongside immediate eviction of cached and pending book auth entries. Any in-flight auth check compares its starting generation to the current generation before caching or returning; if stale, it discards the result and re-checks.
  - *Why*: Fixes both the cached-role bug and the race window where a slow DB check finishes after a demotion and poisons the socket's cache.

- **Decision 4: Spine-First Reconnect Handshake + Abuse-Safe Queueing**
  - *Chosen Approach*: On socket connect/reconnect, Studio sends only the spine's initial sync/auth request first and holds chapter sync/resync frames until spine authorization settles, then flushes chapter frames in paced batches. On the server, once a book is authorized on a socket, chapter frames bypass the unauthenticated queue entirely, while unauthenticated/unknown-book floods remain strictly bounded (`4408`), and large legitimate single-book reconnect bursts (300+ chapters) are handled cleanly without dropping the socket.
  - *Why*: A legitimate 300-chapter book with unsynced edits in every chapter must never close its own reconnect, while abusive unauthenticated sockets must still be terminated promptly.

- **Decision 5: Fast-Path Size Tracking & Disposable-Doc Cap Probing**
  - *Chosen Approach*: Track the encoded byte size of each live Yjs document in memory so normal edits skip full-document serialization before applying. Only when `knownSize + incomingUpdateSize` approaches the 5 MiB cap (within a safety margin) does the server clone into a disposable probe document *before* touching the live document. If the probe exceeds the cap, the update is rejected cleanly with the live document untouched.
  - *Why*: Eliminates wasted CPU on every keystroke and removes the concurrency hazard of swapping/destroying an active `Y.Doc` that other socket handlers reference.

- **Decision 6: Dedicated Agora Book-Read Route Instead of Widening the Manuscripts Route**
  - *Chosen Approach*: Revert all shared-access logic from the standard manuscripts endpoint (keeping it strictly owner-only) and add a dedicated Agora book-read endpoint that enforces active circle membership and hydrates owner pictures.
  - *Why*: Keeps the core solo manuscripts API surface narrow and auditable while giving Agora members a clean, permission-checked read path.

- **Decision 7: `navigator.onLine` as a Non-Blocking Hint Only**
  - *Chosen Approach*: Never refuse `connect()`, tear down an active socket, or mark a working socket closed solely because `navigator.onLine === false`. Keep normal reconnect backoff running, and use the `online` browser event purely as a wake-up signal to retry immediately when disconnected.
  - *Why*: Desktop and mobile browsers routinely report false-negative `navigator.onLine === false` on VPNs, localhost, or split-tunnel networks even when the server is fully reachable.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                              Beuk Studio (Browser)                           │
│                                                                              │
│  ┌────────────────────┐   ┌─────────────────────────┐   ┌─────────────────┐  │
│  │  Editor & Presence │   │  Dedicated Feedback     │   │  Circle Drawer  │  │
│  │  • Remote carets   │   │  Margin Panel           │   │  • Members/Roles│  │
│  │  • Jump to writer  │   │  • [This chapter|Book]  │   │  • Jump/Follow  │  │
│  │  • Local Follow    │   │  • @mention popover     │   │  • Checkpoints  │  │
│  │  • Reviewer R/O    │   │  • Threads & Resolve    │   │  • Pre-restore  │  │
│  └─────────┬──────────┘   └────────────┬────────────┘   └────────┬────────┘  │
│            │                           │                         │           │
│            ▼                           ▼                         ▼           │
│  ┌───────────────────────────────────┐ ┌──────────────────────────────────┐  │
│  │ Agora WS Transport                │ │ Agora REST Client                │  │
│  │ • Spine-first reconnect handshake │ │ • Dedicated Agora book-read API  │  │
│  │ • navigator.onLine hint-only      │ │ • Server-validated comment API   │  │
│  │ • Live Yjs spine + chapter sync   │ │ • Checkpoints & member roles API │  │
│  └─────────────────┬─────────────────┘ └────────────────┬─────────────────┘  │
└────────────────────┼────────────────────────────────────┼────────────────────┘
                     │ WebSocket (/agora)                 │ HTTPS (/api/agora/*)
                     ▼                                    ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                           Beuk Server (Express + Hub)                        │
│                                                                              │
│  ┌────────────────────────────────────┐  ┌────────────────────────────────┐  │
│  │ Auth & Session Lifecycle           │  │ Agora REST Routes              │  │
│  │ • Logout / Password / Reset / Del  │──┼▶ Member Role PATCH (bumps gen) │  │
│  │   → immediate hub.disconnectUser() │  │ • Book-Read GET (member+pics)  │  │
│  └─────────────────┬──────────────────┘  │ • Comments CRUD & Resolve API  │  │
│                    │                     │   (fresh DB role, stamp author,│  │
│                    ▼                     │    cap body & active @mentions)│  │
│  ┌────────────────────────────────────┐  │ • Checkpoints Create & Restore │  │
│  │ Agora Hub & WS Multiplexer         │◀─┤   (mandatory pre_restore snap) │  │
│  │ • Per-book membership generation   │  └───────────────┬────────────────┘  │
│  │ • Generation-guarded bookAuth cache│                  │                   │
│  │ • Safe large-book reconnect queue  │    openDirectConnection()            │
│  │ • Cached byte size + pre-mutate    │    (broadcast + persist + mirror)    │
│  │   disposable-doc cap probe         │                  │                   │
│  └─────────────────┬──────────────────┘                  │                   │
│                    ▼                                     ▼                   │
│  ┌────────────────────────────────────────────────────────────────────────┐  │
│  │ Live Y.Docs (Spine w/ ~c:<id> notes + Chapter Bodies)                  │  │
│  │   ↕ Debounced Persist & Mirror                                         │  │
│  │ Database (agora_books, agora_members, agora_docs, agora_snapshots,     │  │
│  │           manuscripts — owner-only route untouched)                    │  │
│  └────────────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Data Model & State

- **Circle Membership & Roles**:
  - Roles: `owner`, `co_author`, `reviewer`, `viewer`.
  - Rights matrix:
    - `owner`: `read`, `write`, `comment`, `invite`, `remove`, `close`, `checkpoint`, `restore`, `manage_roles`, plus resolve/delete any comment.
    - `co_author`: `read`, `write`, `comment`, `checkpoint`, `leave`, plus resolve comments and edit/delete own comments.
    - `reviewer`: `read`, `comment`, `leave` (WebSocket `readOnly: true`, edits/deletes own comments only).
    - `viewer`: `read`, `leave` (WebSocket `readOnly: true`, no commenting).
- **Attributed Margin Comment (Backward-Compatible Spine Note Entry)**:
  - Stored inside each section's note map (`~c:<id>`) in the spine Yjs document:
    - Existing fields preserved: `id`, `category`, `anchor` (`start`, `end`, `quote`, `prefix`, `suffix`), `body`, `replies`, `resolved`, `resolvedAt`, `createdAt`, `updatedAt`.
    - Optional Agora attribution fields: `authorId`, `authorName`, `mentions` (array of verified active circle member user IDs, capped per comment).
    - Replies preserve `id`, `body`, `createdAt`, plus optional `authorId`, `authorName`, `mentions`.
  - Solo books and older comments without `authorId`/`authorName`/`mentions` normalize and render cleanly without migration.
- **Hub Authorization & Size Tracking State**:
  - `membershipGen`: Map keyed by book (or book+user) storing an integer generation counter incremented on role change, removal, or circle close.
  - `docStateBytes`: Map keyed by `docName` caching the last known encoded Yjs byte length for fast-path cap checks.
- **Local Studio Presence & Follow State**:
  - `followingPeerId: string | null` stored exclusively in client-side Studio state (never sent in awareness frames). Tracks the peer's latest `chapterKey` and `caretOffset` from live awareness updates.
- **Checkpoints**:
  - Stored in the existing `agora_snapshots` table with `kind` (`manual`, `pre_restore`, `auto_daily`, etc.), descriptive `label`, creator user ID, word count, and full spine + chapter Yjs states.

### Interactive Component & State Mapping

- **Dedicated Feedback Margin Panel (`This chapter` / `Whole book` tabs)**:
  - Subscribes reactively to section note maps across the active chapter (and all chapters for the Whole book tab) plus active circle members.
  - Supports Open / Resolved filtering, `@mention` highlighting for notes addressing the current user, and click-to-jump (switches chapter if needed and flashes/scrolls to the resolved passage anchor).
  - In Agora mode, Create / Reply / Edit / Resolve / Delete dispatch to the server-validated Agora comment REST endpoints; buttons are enabled strictly according to the member's role and comment ownership. In solo mode, local-first Yjs note helpers continue unchanged.
- **`@mention` Composer Popover**:
  - Watches `@query` at the caret inside comment/reply textareas, filters active circle members by name/handle, supports Up/Down/Enter/Escape keyboard navigation, inserts `@Name` cleanly, and tracks bounded mentioned user IDs sent alongside the body for server validation.
- **Presence Strip & Circle Drawer (`Jump to writer` + `Follow`)**:
  - Clicking an active peer invokes `jumpToPeer(peer)` → opens `peer.chapterKey` if different, waits for editor mount, and scrolls to `peer.caretOffset`.
  - Clicking **Follow** sets `followingPeerId = peer.userId` and performs an immediate jump; subsequent awareness updates for that peer auto-switch chapters and smoothly center their caret. Any user wheel/pointer scroll inside the editor container or local ProseMirror text transaction clears `followingPeerId` automatically.
- **Circle Checkpoints Panel**:
  - Lists checkpoints with creator, timestamp, and clear labeling for `pre_restore` safety checkpoints.
  - **Save checkpoint** creates a named manual snapshot; **Restore** (owner-only) requires explicit confirmation, invokes in-place restore (which creates the mandatory `pre_restore` checkpoint first), and refreshes the list so the new safety checkpoint is immediately visible and restorable.

### Verification & Red-Before-Green Test Plan

Every fix and feature will follow strict red-before-green test discipline—writing and running each test first so it fails against the pre-fix code, then implementing the fix and verifying it passes—followed by full existing server, Studio unit, i18n/strings, export, and headless browser multi-writer verification:

1. **Fix 1 Tests (Role change & in-flight auth race)**:
   - Co-author demoted to viewer cannot write to a new chapter opened on the same socket after demotion.
   - Hold an in-flight auth DB check open, demote the member while it is pending, release it, and assert the next chapter write is refused.
2. **Fix 2 Test (Sign-out mid-socket)**:
   - Sign out an authenticated user with an open Agora socket and assert opening a new chapter on that socket is refused / disconnected.
3. **Fix 3 Test (300-chapter reconnect burst)**:
   - Reconnect a 300-chapter book where every chapter carries an unsynced edit over one socket; assert zero socket closes and all 300 chapter edits persisted.
4. **Fix 4 Tests (Cap probe, zero-destroy rollback, neutral wording)**:
   - Verify normal edits avoid redundant pre-encode, oversized writes leave the exact same live `Y.Doc` instance intact without `destroy()`, and oversized spine/chapter errors use the updated neutral copy + regenerated string packs.
5. **Fix 5 Test (`navigator.onLine` hint-only)**:
   - Stub `navigator.onLine = false` while the server is reachable and assert the transport connects cleanly without refusing or closing.
6. **Fix 6 Test (Owner-only manuscripts route + dedicated Agora book-read route)**:
   - Verify the standard manuscripts route rejects non-owner circle members again (404), while the dedicated Agora book-read route serves active circle members with owner pictures hydrated and rejects non-members (403).
7. **Ask 7 Tests (Live Critique, Presence & Checkpoints)**:
   - Reviewer's WebSocket Yjs update is refused, while reviewer's REST comment is stored with server-stamped `authorId` and `authorName`.
   - Co-author sending a spoofed `authorId`/`authorName` has their comment stored strictly under their own session identity (or rejected).
   - Reviewer cannot delete another member's comment (403); owner can resolve anyone's comment.
   - Demoting a reviewer to viewer blocks their next comment immediately (403).
   - In-place restore creates an automatic `pre_restore` checkpoint whose subsequent restore brings back the exact pre-restore text.
   - Exporting a book containing Agora comments (EPUB / DOCX / export renderer) produces zero comment text in the exported output.
   - `@mention` rejects non-members / enforces per-comment mention caps, and oversized comment bodies are rejected (400).
   - Studio unit tests for Feedback panel tabs, `@mention` filtering, Jump to writer, and Follow mode auto-cancel on scroll/edit.
   - Full existing regression suites (`agora-server`, `agora-off`, strings/l10n/invite tests, Studio Vitest suite, and Playwright two-writer browser check).
