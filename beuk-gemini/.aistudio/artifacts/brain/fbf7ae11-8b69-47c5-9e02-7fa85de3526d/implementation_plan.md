# Agora Part 1 — Live Co-Writing for Beuk

Build **Agora Part 1** (live multi-writer co-writing around one book) as a clean, drop-in plug-in for Beuk covering both the **server core (Part 1a)** and the **Studio 2.0 writer experience (Part 1b)**. Writers can start a circle on any shelf book, invite paid collaborators by email, write together in real time with live carets and calm paragraph presence, keep writing offline with automatic merge, and stay protected by honest sync status, strict membership enforcement, and full backup and deletion safeguards.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> Please review three workspace findings and confirm how you would like us to proceed before we start writing code.

- **Workspace Stop-Condition Findings**: In this workspace snapshot, there is no `.git` commit history and no vendored patched Yjs folder (stock `yjs 13.6.33` and `@tiptap/y-tiptap 3.0.10` are installed). We will keep both packages untouched at their exact pins and record this honestly on the first line of the final hand-off report.
- **Building Both Part 1a (Server) and Part 1b (Studio) Together** *(Recommended)*: Because the server Agora layer is not yet present in the repo and both Part 1a and Part 1b specifications were provided, we will deliver both halves cleanly decoupled behind the plug-in boundary (with separate wiring diff sheets for server and studio) so the studio calls the exact Part 1a route and socket contract.
- **Strict Plug-In Boundary + Isolated Live Preview** *(Recommended)*: We will strictly obey Hand-off Rule 2 (zero edits to protected server entrypoints, routes, migrations, Docker/Caddy files, or package manifests; every required edit is delivered as an exact unified diff in the wiring sheets). To let you immediately inspect and love the live Agora UI in this workspace without polluting the delivery, we can include a single isolated, deletable preview bootstrap file at the root that turns on a live preview circle in Studio 2.0, while keeping `AGORA_ENABLED` strictly off by default in production code.
- **Open Cases Preserved Without Inventing Designs**: Per the authoritative design, the four named open cases (undo of a block rebuild deleting others' typing, twin concurrent rebuilds of one paragraph, refusing older studio builds, and remote caret placement in the brief gap between a rebuild and the next awareness tick) will be captured as honest tests documenting today's behavior rather than invented rules.

---

## 1. Overview & Core Concept

- **What It Does**: Turns any solo shelf book into an **Agora circle** where up to 25 paid writers (owners, co-authors, and read-only viewers) co-write the same manuscript simultaneously—down to the same sentence—with offline resilience, honest sync indicators, live carets, email invitations, server-managed History snapshots, and instant revocation.
- **Target Audience / Persona**: Co-authors drafting a novel together, indie authors collaborating with editors, and small publishing teams working inside Beuk Studio 2.0 without handing manuscripts to third-party cloud editors.
- **Key Value**: Brings Google-Docs-grade real-time co-writing to Beuk's local-first, book-grade writing studio while guaranteeing that no writer's words, settings, pictures, or History are ever silently overwritten or lost—and that every shared book still produces byte-identical v1 exports, EPUBs, and backups.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Starting a Circle (Shelf → Live Book)**:
   - On any owned shelf book, a paid writer chooses **"Start a circle…"** (trial or lapsed accounts see *"Agora is part of the paid plan"* with a clear path to subscribe).
   - Studio performs a **forced save first** and waits for the shelf to confirm it holds the device's latest revision; if saving fails, conversion is refused with the exact reason.
   - The server converts the manuscript once into a spine document plus per-chapter documents and returns the Agora ID. The device switches cleanly to the Agora copy (addressed locally by Agora ID while preserving `meta.bookId`), and solo cloud save turns off.
   - Other devices belonging to the owner learn from the shelf list that the book is now in a circle. If another device holds unsaved solo edits the shelf never received, Studio preserves them automatically as a **separate solo book** and tells the writer clearly—never merging blindly or dropping work.
2. **Inviting & Managing the Circle**:
   - Clicking the **Agora badge** in the editor or shelf opens the calm **Circle Drawer / Popover** showing live active members, everyone's role, and pending invitations.
   - Only the **Owner** sees working controls to invite by email (choosing Co-author or Viewer), change a member's role, revoke pending invites, remove members, restore a snapshot, or end the circle.
   - Creating an invite sends a branded Olive & Cream invitation email through Beuk's mailer and reveals the one-time invite link once so the owner can also share it directly.
   - Opening the invite link lands on a dedicated **Agora Invite Landing Page** (*"You're invited into the circle of \<book\>"*) that walks the invitee through sign-in/sign-up, verifies a paid plan (keeping the invite alive for 14 days if they need to subscribe first), and places the book on their shelf.
3. **Co-Writing Live with Calm Presence**:
   - Connected writers appear as an understated avatar rail showing initials, curated ink color, and which chapter each person is currently viewing (also surfaced subtly next to chapters in the outline).
   - Inside the chapter, each co-author's live **named caret** tracks smoothly without jitter, and the paragraph another writer is currently editing receives a whisper-faint warm tint derived from Beuk's existing theme tokens—never locking anyone out.
   - A **Viewer** (or a **lapsed member** whose subscription paused) immediately gets a non-editable editor with a clear explanation of why writing is paused, while reading and exporting remain open. When a lapsed member renews, writing returns automatically without reopening the book.
4. **Honest Sync Status & Offline Recovery**:
   - The sync line reports only verified states: **In the circle**, **Connecting…**, **Offline — N changes waiting** (exact count from unsynced changes), **Not in this circle** (with the server's reason), and **Saved to the circle** strictly after server acknowledgement (screen-reader label: *"Agora: saved to the circle"*).
   - When a writer returns from offline, local Yjs edits merge automatically and the keystroke rescue protects in-flight letters across concurrent block rebuilds.
5. **Removal & Deletion Safeguards**:
   - Before removing someone, the owner confirms with exact, unsoftened wording: *"\<Name\> loses access now. Beuk removes the book from their devices the next time they open it. What they wrote stays in the book."*
   - The removed writer receives an immediate email and, on their next connection, a blocking single-button notice naming who removed them and when—plus the exact count of any unsynced local changes that will be lost—before clearing the local copy upon acknowledgement.

### Visual Identity & Theme

- **Aesthetic Direction — Quiet Literary Salon**: Restrained, tactile editorial craft that feels native to Beuk's Paper and Candlelight themes. Generous breathing room, crisp hairline borders, single-level surface elevation, and zero mechanical clutter or candy-colored pill capsules.
- **Strict Brand Palette Discipline**:
  - **Agora's Own Surfaces ONLY** (the Agora book badge, the invite email, and the invite landing page): Deep Olive `#45450C`, Warm Cream `#F9F1DD`, and Ink `#2B2B1E` (using a dedicated named image slot for the supplied `ãgØra` wordmark with `alt="Agora"`, never drawing a substitute logo).
  - **Everywhere Else in Studio**: Inherits Beuk's existing Paper and Candlelight CSS tokens (`--bg`, `--panel`, `--ink`, `--muted`, `--line`, `--accent`) so co-writing never clashes with the writer's chosen desk atmosphere.
- **Curated Co-Author Presence Inks**: A calm bookbinding palette (terracotta, botanical sage, slate indigo, warm ochre, plum, cedar) calibrated for WCAG AA legibility in both Paper and Candlelight modes, paired with a whisper-faint tinted wash on active remote paragraphs.
- **Typography & Hierarchy**: Classical editorial serif display headings on the Agora invite landing page and email paired with Beuk's clean interface sans for controls and tabular numerals (`tabular-nums`) for member counts, pending change counters, and snapshot timestamps.
- **Interactive Feedback & Motion**: Compositor-only `opacity`/`transform` transitions settling in under 180 ms (`prefers-reduced-motion` honored), subtle entrance/exit notices (*"\<Name\> joined the circle"*, *"\<Name\> left the circle"*), and zero decorative pulsing dots on static labels.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — One Shared WebSocket, Multiple Named Documents**
  - *Chosen Approach*: Spine document (`book/<bookId>/spine`) plus one document per chapter (`book/<bookId>/sec/<sectionKey>`) multiplexed over a single `/agora` Hocuspocus socket, each backed locally by `y-indexeddb` with the solo one-writer-per-device Web Lock disabled for Agora books.
  - *Why*: Enables per-document authorization (ready for Part 5 chapter rights), keeps memory light on long novels, and allows instant offline opens across multiple tabs.
  - *Alternatives Considered*: One monolithic Yjs document per book (rejected—cannot enforce per-chapter access and forces every collaborator to download the entire book upfront).

- **Decision 2 — Debounced Binary Persistence + Byte-Identical JSON Mirror**
  - *Chosen Approach*: Debounced persistence of Yjs document state to `agora_docs`, immediately followed by rebuilding and mirroring the v1 manuscript JSON into the owner's `manuscripts.doc` row.
  - *Why*: Guarantees EPUB builds, Print/PDF, beta-reader shares, and v1 backups stay byte-identical to `exportBook` without rewriting Beuk's entire publishing pipeline.
  - *Alternatives Considered*: Reading Yjs directly in every export route (rejected—duplicates normalization logic and risks drift from Beuk's tested export closures).

- **Decision 3 — Paid-Member Enforcement Across Three Checkpoints**
  - *Chosen Approach*: Every role (owner, co-author, viewer) requires `subscribed` or `grace` access (free `trial` is not paid), checked on the server when starting a circle, accepting an invite, and establishing or maintaining any socket connection. Lapsed members drop to read-only immediately while keeping reading, export (P4), and their seat.
  - *Why*: Matches V's explicit billing policy while upholding P4 so writers never lose access to their own manuscripts.

- **Decision 4 — Three-Way Outside Writes & Server-Side Keystroke Rescue**
  - *Chosen Approach*: External writes (MCP whole-book PUTs, Aris edits) compare incoming text against the mirrored ETag copy the caller originally read and apply only changed sections via `openDirectConnection` three-way; meanwhile, the server's `beforeHandleMessage` inspects each sender's raw delete set to rescue unseen cascade-deleted letters that the server held.
  - *Why*: Prevents an external tool or relay re-encoding from silently erasing letters writers typed moments earlier.

- **Decision 5 — Server-Held History Snapshots & 30-Day Owner Picture Store**
  - *Chosen Approach*: Automatic and manual History snapshots live on the server (never bloating the shared spine); "Use on every chapter" awaits a server snapshot confirmation before writing; pictures live in the owner's store, served by hash to members, and are swept only after 30 days unreferenced.
  - *Why*: Eliminates client pruning races, avoids duplicating image megabytes in Yjs state, and prevents one collaborator's cleanup from deleting another's newly added plate.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### System Architecture & Component Hierarchy

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                           BEUK STUDIO 2.0 (CLIENT)                         │
│                                                                            │
│  ┌──────────────────────┐   ┌───────────────────────┐   ┌───────────────┐  │
│  │  Top Bar & Shelf     │   │  Chapter Editor       │   │ Circle Drawer │  │
│  │  • Olive/Cream Badge │   │  • Live Named Carets  │   │ • Member List │  │
│  │  • Honest Sync Line  │   │  • Remote Para Tint   │   │ • Invite Flow │  │
│  │  • Avatar Rail       │   │  • Read-Only Guard    │   │ • Role/Remove │  │
│  └──────────┬───────────┘   │  • Caret Keeper +     │   └───────┬───────┘  │
│             │               │    Keystroke Rescue   │           │          │
│             │               └───────────┬───────────┘           │          │
│             └───────────────────────────┼───────────────────────┘          │
│                                         ▼                                  │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │                     Agora Studio Session Manager                     │  │
│  │  • Shared Hocuspocus Socket + Per-Doc Providers (Spine + Chapters)   │  │
│  │  • y-indexeddb Local Cache (Addressed by Agora ID; Solo Save OFF)    │  │
│  │  • Awareness Store (Chapter Presence, Carets, Active Paragraphs)     │  │
│  │  • Conversion Orchestrator (Forced Save → Convert → Solo Split Guard)│  │
│  │  • Blocking Removal Notice + Server History & Hash Picture Loader    │  │
│  └──────────────────────────┬───────────────────────────┬───────────────┘  │
└─────────────────────────────┼───────────────────────────┼──────────────────┘
                              │ WebSocket (/agora)        │ REST (/api/agora/*)
                              │ Cookie + Origin Check     │ Cookie Auth
                              ▼                           ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                        BEUK SERVER — AGORA PLUG-IN                         │
│                                                                            │
│  ┌────────────────────────────────────┐  ┌──────────────────────────────┐  │
│  │  In-Process Hocuspocus Engine      │  │  Agora HTTP & Page Routes    │  │
│  │  • Double-Check Upgrade (Origin +  │  │  • Circle Convert & Lifecycle│  │
│  │    beuk_session via sessionUser)   │  │  • Members, Roles & Removal  │  │
│  │  • Paid & Role Guard (readOnly)    │  │  • Invites + Olive/Cream     │  │
│  │  • Payload, Queue & Per-User Caps  │  │    Email & Landing Page      │  │
│  │  • Server Keystroke Rescue Hook    │  │  • Server History & In-Place │  │
│  │  • Direct Connection (3-Way Merge) │  │    Owner Restore             │  │
│  └─────────────────┬──────────────────┘  │  • Owner Picture Hash Proxy  │  │
│                    │                     └──────────────┬───────────────┘  │
│                    ▼                                    ▼                  │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │              Storage, JSON Mirror & Access Control Core              │  │
│  │  • agora_books  • agora_docs  • agora_members  • agora_invites       │  │
│  │  • Debounced Store → Byte-Identical JSON Mirror to manuscripts.doc   │  │
│  │  • Unified "Owner or Member with Right" Access Helper                │  │
│  │  • Backup & Account-Deletion Classifications + Privacy Inventory     │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────────┘
```

### Data Model & Lifecycle Classification

| Entity | Purpose | Backup Classification | Account Deletion Behavior |
| :--- | :--- | :--- | :--- |
| **Agora Books** (`agora_books`) | Maps Agora ID to the owner's shelf manuscript, owner ID, and creation timestamp | Included in backups (`BACKUP_TABLES`) | Deleted with owner's account (cascading docs, members, invites; members notified by email) |
| **Agora Documents** (`agora_docs`) | Binary Yjs state (`bytea`) per named spine and chapter document, plus `updated_at` | Included in backups (`BACKUP_TABLES`) | Deleted with parent Agora book |
| **Agora Members** (`agora_members`) | Membership rows linking book, user, role (`owner`, `co_author`, `viewer`, future-ready for `editor`/`reviewer`), inviter, `added_at`, and `removed_at` / reason metadata | Included in backups (`BACKUP_TABLES`) | Member's own rows deleted on member account deletion; all rows deleted with parent book |
| **Agora Invites** (`agora_invites`) | Pending/accepted/revoked email invites storing only the SHA-256 hash of a 32-character URL-safe token, role, and 14-day expiry | Included in backups (`BACKUP_TABLES`) | Inviter reference detached (`SET NULL`) on inviter deletion; deleted with parent book |

*(History snapshots for Agora books and 30-day picture retention metadata sit alongside these records with full backup and deletion coverage.)*

### Interactive Component & State Mapping

- **Agora Feature Gate**: Studio reads capability flags from the server (`AGORA_ENABLED` + `AGORA_ALLOWLIST`). When off or unlisted, zero Agora UI mounts, no WebSocket opens, and Beuk runs identically to solo mode.
- **Circle Conversion Flow**: `StartCircleDialog` → triggers `forceSaveToShelf()` → verifies matching ETag → calls server conversion endpoint → migrates local registry entry to Agora ID → switches active session to live providers (and splits any unpushed solo edits on secondary devices into a clearly labeled solo book).
- **Live Sync & Presence Controller**: Tracks socket lifecycle (`connecting`, `connected`, `disconnected`, `refused`), server acknowledgement timestamps, `unsyncedChanges` count, active `readOnly` state (role or lapsed plan), and per-chapter awareness map feeding the Top Bar avatar rail, Outline chapter dots, CollaborationCaret overlays, and ProseMirror paragraph-tint decorations.
- **Invite & Member Manager**: Validates email and role, enforces the configurable 25-member cap from server responses, displays the one-time invite URL with copy feedback, handles live role updates and revocations, and triggers V's exact confirmation copy before removal.
- **Removal & Account-Deletion Gate**: Checks membership revocation metadata before opening a cached Agora book, presents the blocking single-button notice with the exact unsynced change count, and wipes the local Agora databases only after acknowledgement.
- **History & Bulk Chapter Guard**: Routes History open/snapshot/copy/restore-in-place and "Use on every chapter" pre-write snapshots to the server endpoints when the active book is an Agora circle.

### Key Security Safeguards

- **Twice-Checked WebSocket Authentication**: Every `/agora` upgrade verifies that the `Origin` header matches Beuk's configured origin before validating the HttpOnly `beuk_session` cookie via `sessionUser`, enforcing payload size limits, rate limits, and per-user connection caps.
- **Server-Enforced Authorization & Instant Revocation**: Role permissions, paid-plan access (`subscribed` or `grace`), and member caps are enforced exclusively on the server across HTTP routes and WebSocket hooks; removing a member immediately terminates all of their active sockets and revokes their beta-reader shares for that book.
- **Hashed One-Time Invite Tokens & Parameterized Queries**: Invitation tokens are generated with 32 cryptographically random URL-safe characters, shown once, stored solely as SHA-256 hashes with 14-day expiry, and every database query uses parameterized SQL with safe HTML escaping on the email template and landing page.
