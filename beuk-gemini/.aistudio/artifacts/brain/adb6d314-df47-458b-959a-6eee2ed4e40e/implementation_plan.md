# Agora Live Critique & Co-Author Presence

Turn Agora from basic live co-typing into a complete collaborative writing room: writers can invite **Reviewers** who leave anchored margin feedback without altering prose, follow co-authors across chapters in real time, see attributed comment threads with `@mentions` across the entire book, and save named Circle Checkpoints before major revisions.

---

### User Review & Critical Decisions

> [!IMPORTANT]
> The decisions below reflect your Phase 1 choices (**Agora collaboration features and session UX**, **one flagship feature built end to end**, focused on **smoother co-authoring and live feedback**). Please confirm the defaults below or request adjustments before we begin building.

- **Confirmed Scope**: One flagship end-to-end collaboration milestone inside Agora — combining live co-author presence & navigation, attributed multi-author margin feedback, the `Reviewer` role, and Circle Checkpoints.
- **Confirmed Role Behavior (Recommended Default)**: Activate the `Reviewer` role alongside `Co-author` and `Viewer`. Reviewers can read every chapter, highlight passages, post/reply to margin comments, and resolve or delete their own threads, while prose editing and chapter reordering remain strictly locked on both client and server.
- **Confirmed Feedback Storage (Recommended Default)**: Keep all comments inside Beuk's native per-note chapter model so feedback survives if a circle closes back to solo mode and never leaks into EPUB, Print PDF, Word DOCX, or Book Preview exports. Reviewer comment mutations are routed through validated server endpoints that write safely into the live document and broadcast in real time.
- **Confirmed Follow Mode Behavior (Recommended Default)**: Clicking any active peer in the Agora bar jumps straight to their chapter and cursor; toggling **Follow** tracks them across chapters and scrolling, and automatically pauses the instant you scroll manually or click into the page to edit.

---

### 1. Overview & Core Concept

- **What It Does**: Adds four tightly integrated live-collaboration capabilities to Agora mode while keeping solo Beuk completely untouched:
  1. **Reviewer Role & Server-Safe Margin Critique**: Owners can invite editors, beta readers, or sensitivity readers as **Reviewers** who can highlight any passage and leave threaded margin notes without risking accidental manuscript edits.
  2. **Attributed Multi-Author Feedback, `@Mentions` & Book-Wide Stream**: Every comment and reply carries its author's name, assigned circle color, and timestamp, supports `@mention` autocomplete for circle members, and appears in a unified **This Chapter / Whole Book** feedback stream with live cross-chapter jump notifications.
  3. **Live Co-Author Navigation & Follow Mode**: Displays active circle members right in the Agora mode strip and chapter outline, renders remote text selection highlights alongside remote carets, and provides one-click **Jump to writer** and **Follow** tracking.
  4. **Circle Checkpoints**: Surfaces Agora's server-backed snapshots inside the Circle Drawer so co-authors can save named milestones before heavy collaborative rewrites and owners can restore a checkpoint in place for everyone.
- **Target Audience / Persona**: Co-authors drafting a shared novel or non-fiction manuscript together, and authors working live with a developmental editor or beta reader inside an Agora circle.
- **Key Value**: Eliminates the awkward "which chapter are you on?" / "who left this note?" friction during live writing and critique sessions, and unlocks safe editorial review without granting full manuscript write access.

---

### 2. User Experience & Visual Design

#### Key User Flows

1. **Inviting a Reviewer & Leaving Feedback on Read-Only Prose**:
   - The owner opens the Circle Drawer, enters a reader's email, selects **Reviewer**, and sends or copies the one-time invite link.
   - When the reviewer opens the book, a calm read-only prose notice clarifies they can read and comment without editing text.
   - Selecting any phrase opens a streamlined floating **Add Comment** action (editing marks like Bold/Italic stay hidden for reviewers). Submitting posts the anchored comment immediately to the server, highlights the passage in the manuscript, and broadcasts a live notice to connected members.
2. **Co-Authoring with `@Mentions` & Cross-Chapter Live Alerts**:
   - While writing in Chapter 7, a co-author receives a quiet corner notice: `"Mira mentioned you in Chapter 3 — Jump"`.
   - Clicking **Jump** switches directly to Chapter 3, scrolls smoothly to the quoted passage, and focuses the thread in the Split Reference Pane.
   - Inside the Split Reference Pane's **Feedback** tab, writers can switch between **This chapter** and **All chapters**, filter by **Open**, **Resolved**, or **Mentions to me**, reply with `@` member suggestions, and resolve threads with clear attribution (`"Resolved by Devon · 2m ago"`).
3. **Jump-to-Writer & Live Follow Mode**:
   - The Olive & Cream Agora strip displays compact circular initials for active peers currently online, ordered by activity.
   - Hovering shows `"Mira · Chapter 3: The Harbor"`; clicking jumps directly to Mira's chapter and cursor position.
   - Clicking **Follow** locks onto Mira's viewport (showing `"Following Mira · Stop"` in the Agora strip) and switches chapters automatically if Mira moves to another scene. Scrolling manually or typing immediately disengages Follow so the user never fights the viewport.
   - Inside the manuscript outline sidebar, chapters with active writers show subtle inline peer initials and an unboxed open-comment count (`· 3`), giving instant spatial awareness across the whole book.
4. **Saving & Restoring a Circle Checkpoint**:
   - Before a big collaborative restructuring pass, an owner or co-author opens the Circle Drawer's **Checkpoints** section, enters a short label (`"Before Act II split"`), and clicks **Save checkpoint**.
   - Owners see a clean chronological list of checkpoints (label, author, word count in tabular numerals, relative timestamp) with a two-step **Restore** confirmation that updates the live session in place for all connected members.

#### Visual Identity & Theme

- **Aesthetic Direction**: Calm, book-first editorial studio. All workspace panels, comment cards, outline annotations, and drawer sections strictly honor Beuk's existing **Paper** (light) and **Candlelight** (dark) design tokens so the writing page remains the undisputed focal anchor.
- **Color Palette & Mood (60-30-10 Discipline)**:
  - **60% Dominant Neutral Canvas**: Existing Paper (`--paper`, `--bg`) and Candlelight warm dark surfaces keep long reading and critique sessions restful.
  - **30% Structural Surfaces**: Existing `--panel`, `--panel-2`, `--line`, and `--muted` hairline dividers separate threads, replies, and checkpoint rows cleanly via whitespace rather than nested boxes.
  - **10% Accent Budget**: Agora's signature **Olive & Cream** (`#45450C`, `#F9F1DD`, `#2B2B1E`) remains scoped exclusively to the top Agora mode strip and badge. Individual collaborator presence (carets, soft selection highlights, small avatar circles) uses Beuk's curated 8-color outline palette (`--ol-c0` through `--ol-c7`) paired with explicit text names so no state relies on hue alone.
- **Typography & Hierarchy**:
  - Preserves Beuk's existing EB Garamond / literary serif prose hierarchy on the writing desk and clean UI sans (`--ui-font`) for controls, comment threads, and drawer metadata.
  - All counts, timestamps, and checkpoint word counts use tabular numerals (`font-variant-numeric: tabular-nums`) for crisp alignment.
  - **Zero-Pill Metadata Discipline**: Author attribution, chapter names, timestamps, and open comment counts are rendered as quiet inline text separated by middle dots (`Mira · Chapter 3 · 4m ago`) — never boxed pill capsules or thick left accent bars.
- **Component Styling & Layout**:
  - Single-elevation flat cards with hairline borders (`1px solid var(--line)`) and generous internal spacing.
  - All top-strip actions, tabs, and filter buttons remain single-line with clean truncation for long chapter or member names, honoring RTL logical CSS properties (`inset-inline-*`, `padding-inline-*`) across all 15 supported studio languages.

#### Interactive Feedback & Motion

- **Crisp Micro-Interactions**: Hover and focus states settle within `150ms` using compositor-only `transform` and `opacity` transitions, honoring `prefers-reduced-motion`.
- **Optimistic Feedback with Honest Sync**: Co-author comments appear immediately and reconcile cleanly with Yjs; Reviewer comments show a subtle saving state until server confirmation and cleanly surface an inline error banner with retry if offline or unauthorized.
- **Empty & Edge States**: Clear empty states for chapters with zero open comments, filtered views with no `@mentions`, and books with no saved checkpoints yet. Detached comment anchors (when surrounding prose was heavily rewritten) remain readable in the feed with their original quoted snippet preserved.

---

### 3. Key Product Decisions & Trade-Offs

- **Decision 1: Server-Mediated Commenting for `Reviewer` vs. Opening Spine Yjs Writes**
  - *Chosen Approach*: Keep `Reviewer` strictly `readOnly` on the WebSocket Yjs channel and expose dedicated server-validated REST endpoints for creating comments, posting replies, resolving, and deleting own notes. The server writes the validated note into the live spine document through Agora's existing direct-connection path and broadcasts both the Yjs delta and a lightweight live feedback event.
  - *Why*: Eliminates any possibility of a reviewer client modifying chapter titles, reordering scenes, or altering manuscript prose, while ensuring the server stamps authoritative user identity on every reviewer note.
  - *Alternatives Considered*: Granting partial Yjs write permissions on the spine document. Passed over because Yjs binary updates cannot be cheaply or reliably constrained to a single sub-key without complex server-side CRDT inspection.

- **Decision 2: Native Per-Note Book Storage vs. Separate Agora-Only Comment Database Table**
  - *Chosen Approach*: Extend Beuk's existing per-note comment entries (`authorId`, `authorName`, `authorColor`, `mentions`, `resolvedBy`) rather than introducing a parallel comment store.
  - *Why*: Guarantees zero duplication, seamless offline/online reconciliation for co-authors, automatic preservation of all editorial feedback when an owner closes the circle back to solo mode, and 100% clean EPUB/PDF/DOCX exports.
  - *Alternatives Considered*: Storing Agora comments solely in a separate SQL table. Passed over because closing a circle would either orphan or erase the circle's editorial feedback, and writers would face two disconnected comment systems between solo and Agora books.

- **Decision 3: Ephemeral Follow Mode & Selection Presence via Existing Awareness Channel**
  - *Chosen Approach*: Carry remote selection highlights (using the already-present `anchorOffset` and `caretOffset` fields) and live feedback pings over the existing multiplexed `/agora` WebSocket, keeping Follow state purely local to the following user's browser tab.
  - *Why*: Zero extra connections, minimal bandwidth, instant cancellation on local scroll/edit, and no server storage overhead for transient viewport state.
  - *Alternatives Considered*: Server-persisted presenter/follower rooms. Passed over to keep the writing room calm, non-hierarchical, and free of forced viewport hijacking.

- **Decision 4: Surfacing Circle Checkpoints Inside the Existing Circle Drawer**
  - *Chosen Approach*: Add a clean **Members / Checkpoints** tab switch inside the Circle Drawer rather than adding a new top-bar modal.
  - *Why*: Keeps Studio's top bar uncluttered, puts team history right next to team management, and leverages Agora's already-implemented server snapshot creation and in-place restore logic.

---

### 4. Technical Architecture & Data Strategy *(Technical Reference)*

#### System & Component Architecture

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                           Studio 2.0 (Browser Tab)                           │
│                                                                              │
│  ┌─────────────────────────┐   ┌───────────────────────┐   ┌──────────────┐  │
│  │    Agora Mode Strip     │   │  Manuscript Outline   │   │Circle Drawer │  │
│  │ • Active Peer Avatars   │   │ • Per-Chapter Peer    │   │ • Members &  │  │
│  │ • Jump & Follow Toggle  │   │   Initials            │   │   Reviewer   │  │
│  │ • Honest Sync Line      │   │ • Open Feedback Count │   │   Invites    │  │
│  └───────────┬─────────────┘   └───────────┬───────────┘   │ • Checkpoints│  │
│              │                             │               └──────┬───────┘  │
│              ▼                             ▼                      │          │
│  ┌──────────────────────────────────────────────────────┐         │          │
│  │              Writing Desk & Split Pane               │         │          │
│  │  ┌────────────────────────┐ ┌─────────────────────┐  │         │          │
│  │  │   ProseMirror Editor   │ │  Split Feedback Tab │  │         │          │
│  │  │ • Remote Carets        │ │ • Chapter / All     │  │         │          │
│  │  │ • Remote Selections    │ │ • Author & @Mention │  │         │          │
│  │  │ • Comment Anchors      │ │   Filters           │  │         │          │
│  │  │ • Reviewer Selection   │ │ • Attributed Thread │  │         │          │
│  │  │   "Comment Only" Bar   │ │   Replies & Resolve │  │         │          │
│  │  └───────────┬────────────┘ └──────────┬──────────┘  │         │          │
│  └──────────────┼─────────────────────────┼─────────────┘         │          │
│                 ▼                         ▼                       ▼          │
│  ┌────────────────────────────────────────────────────────────────────────┐  │
│  │      Agora Client Store, Follow Controller & Multiplexed Transport     │  │
│  │  • Yjs Spine & Chapter Docs (co_author/owner write, reviewer read)     │  │
│  │  • Live Awareness (carets, selections) & Feedback Event Notifications  │  │
│  │  • Authenticated REST Client (Reviewer Feedback, Invites, Checkpoints) │  │
│  └──────────────────┬───────────────────────────────┬─────────────────────┘  │
└─────────────────────┼───────────────────────────────┼────────────────────────┘
                      │ WebSocket (/agora)            │ HTTPS REST (/api/agora/*)
                      ▼                               ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                         Beuk Express + WebSocket Server                      │
│                                                                              │
│  ┌──────────────────────────────┐     ┌───────────────────────────────────┐  │
│  │      Agora WebSocket Hub     │◄────┤        Agora REST Router          │  │
│  │ • Origin + Session Auth      │     │ • Role Mgmt (co_author, reviewer, │  │
│  │ • Per-Doc ReadOnly Guard     │     │   viewer) + Paid Plan Checks      │  │
│  │ • Awareness & Feedback Pings │     │ • Reviewer Feedback Endpoints     │  │
│  │ • Direct Connection Writes   │     │ • Snapshot List / Create / Restore│  │
│  └──────────────┬───────────────┘     └─────────────────┬─────────────────┘  │
│                 ▼                                       ▼                    │
│  ┌────────────────────────────────────────────────────────────────────────┐  │
│  │                    Postgres / PGlite Persistence                       │  │
│  │  agora_books · agora_members · agora_invites · agora_docs ·            │  │
│  │  agora_snapshots · manuscripts (mirrored)                              │  │
│  └────────────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────────────┘
```

#### Data Model & State

- **Role Matrix Extension**: Activates `reviewer` in the role-rights matrix with `read`, `comment`, and `leave` rights (while keeping `write`, `export`, `share`, `invite`, `manage_members`, and `restore` off). Existing `co_author` and `owner` gain `comment` and `resolve_any_comment` rights; `viewer` remains strictly `read` + `leave`.
- **Attributed Comment & Reply Shape**: Extends Beuk's existing per-note comment and reply objects with optional backward-compatible fields:
  - `authorId`, `authorName`, `authorColorIndex` (on comments and replies)
  - `mentions` (array of referenced member user IDs)
  - `resolvedByName` (recorded when a thread is resolved)
  - Solo books and older comments without these fields render seamlessly as unattributed local author notes.
- **Wire Protocol Extensions**:
  - Reuses existing `awareness` frames (`chapterKey`, `caretOffset`, `anchorOffset`) so remote selection highlights work without changing connection setup.
  - Adds a lightweight server-broadcast `feedback` event frame (`kind: 'comment' | 'reply' | 'resolved'`, `bookId`, `sectionKey`, `commentId`, `actorId`, `actorName`, `excerpt`, `mentions`) so connected members receive real-time cross-chapter jump notifications even when viewing another chapter.
- **Client Reactive State**:
  - `followingUserId`: tracks which peer the user is actively following (cleared automatically on local scroll/pointer edit or if the followed peer leaves).
  - `liveNotice`: transient actionable feedback notification (`actorName`, `chapterTitle`, `sectionKey`, `commentId`, `isMention`) with a one-click jump action.
  - `bookCommentsIndex`: lightweight reactive summary of open comment counts per chapter derived from the synced spine document for the manuscript outline sidebar and Whole-Book feedback filter.

#### Interactive Component & State Mapping

- **Agora Mode Strip (Peer Avatars & Follow Control)**: Reads `peers` and `followingUserId` from the Agora store. Clicking a peer triggers `jumpToPeer(userId)` (switches active chapter if needed, scrolls caret into view); clicking the Follow toggle sets/clears `followingUserId` and subscribes to incoming awareness updates for that peer; manual scroll or editor focus dispatches `stopFollowing()`.
- **ProseMirror Presence & Selection Extension**: Reads `peers` for the active chapter. Renders each peer's caret widget, subtle non-locking paragraph tint, and — when `anchorOffset !== caretOffset` — an inline tinted range decoration (`Decoration.inline`) highlighting their exact active selection.
- **Floating Selection Toolbar (Reviewer-Aware)**: When `role === 'reviewer'` and the user is not plan-lapsed, allows text selection on the read-only editor and shows only the **Add Comment** action (suppressing formatting and prose-mutating controls). Submitting invokes the authenticated feedback endpoint for reviewers or writes directly to the synced section map + notifies the hub for co-authors/owners.
- **Split Reference Pane (Feedback Tab)**: Supports switching scope (`This chapter` / `All chapters`), filtering (`Open` / `Resolved` / `Mentions to me` / by author), inline `@` member mention picker inside comment and reply inputs, reply submission, resolve/reopen, and delete with Undo (or server delete for reviewers' own notes). Selecting a comment in another chapter switches sections first, waits for editor mount, and jumps to the resolved anchor.
- **Manuscript Outline Sidebar**: Subscribes to `peers` and `bookCommentsIndex` only when an Agora book is active, rendering compact inline peer initials and open-comment counts on each chapter row without affecting solo book rendering.
- **Circle Drawer (Members & Checkpoints Tabs)**: Adds `Reviewer` to the invite role selector and member role dropdown (owner-only), and adds a **Checkpoints** tab wired to list, create (owner/co-author), and confirm-restore (owner-only) Agora snapshots with loading, empty, and error states.

#### Security Safeguards

- **Server-Enforced Role & Ownership Checks**: Every new feedback and checkpoint endpoint verifies the user's authenticated session cookie, active Agora membership, paid-plan status, and role permissions on the server; reviewers cannot send Yjs prose updates over the WebSocket (`readOnly` remains enforced per document) and can only edit or delete comments they authored themselves.
- **Authoritative Server Identity & Strict Input Validation**: All server-side comment mutations and live WebSocket feedback broadcasts validate inputs with strict schemas (length caps, valid section keys, bounded mention lists) and stamp `authorId` / `authorName` strictly from the authenticated user record so clients cannot spoof another writer.
- **Safe Rendering & Parameterized Queries**: Comment bodies, excerpts, `@mention` labels, and checkpoint names are rendered purely through safe React text bindings (zero raw HTML injection), and all database reads/writes continue using parameterized SQL queries.
