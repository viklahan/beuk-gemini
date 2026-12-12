# Agora — the keystroke rescue (Part 0, item 9)

Status: **APPROVED by V, 2026-11-27** ("Approved, get Agora going"); drafted 2026-11-26. Nothing is built. The spike is throwaway and uncommitted:
`C:/Users/vikra/Projects/beuk-wt/agora-rescue-spike/studio/test/_spike-rescue.test.ts` (worktree of
origin/main b5c966d, detached), with its run logs beside it (`_spike-rescue-run3.log`,
`_spike-rescue-out3.log`). Parent document: `2026-11-25-agora-design.md` (Part 0, item 9 there is the
summary of this one).

Labels used here: OBSERVED (seen in a run), DERIVED (follows from code read or from what was observed),
LEAD (not tested), not checked.

## The problem

OBSERVED in 0A (two real tabs, 4 of 4 runs; and in jsdom with `studio/test/caret-pair.ts`): writer A's change
rebuilds a block while writer B types into it. y-tiptap 3.0.10 writes a join, or a paragraph turned into a
heading, as *delete the old block, insert a new one*. B's letter goes into the old block's Yjs text. Yjs drops an
insert into a parent that is deleted (it deletes the item on integration, and a deleted block deletes its
children), so the letter is lost on both sides; with the keeper, B's next letters then go to the end of the
paragraph. This is 0A's accepted known red ("typing through a split then join", `docs/ENGINEERING.md` on
origin/main, the caret-keeper section).

Found while spiking (OBSERVED, jsdom): **a split is a different shape**. y-tiptap trims the first half in place
and writes the second half as a new block. B's letter typed at that moment is not lost: it stays alive at the end
of the first half, away from its words ("The n" | "broabcwn fox…"), and the keeper, seeing its character
alive, keeps the caret with it, so B's next letters follow it into the line before. 0A's task 5 report saw the
same ("The nxyz⏎broabcwn", with and without the keeper); `CHANGELOG.md` and `ENGINEERING.md` on origin/main name
only the join and the heading.

## What a writer's studio can and cannot know

- **Can know, exactly:** which of its own letters died in a remote transaction, and whether each died because a
  block above it died in that same transaction (the cascade) or was deleted on its own. Which of its own letters
  survived while the letters on both sides of them died (the split). Whether the remote change wrote the words
  around those letters again somewhere (the keeper's search).
- **Cannot know from Yjs:** whether the writer whose change deleted the block had seen the letters. Yjs records
  no author and no time for a deletion, and an update carries no state vector of its sender. Origins of the
  sender's new items only give a *lower* bound on what it knew, never an upper one.
- **Can know from the update's bytes:** the update's delete set lists every item the sending document deleted in
  that transaction, cascade included. A letter the sender never had cannot be in it. So *"the incoming update's
  delete set does not name my letter"* proves the sending document did not have it. The converse does not hold:
  a document that held the letter when the deletion reached it names it too (a relay, or a document that
  absorbed the letter after the deletion and then sends a full diff). The test is therefore **sound**: it never
  puts back a letter the deleter had. It is **exact** when the bytes are the deleting writer's own transaction.
- **Where the bytes are the writer's own:** the studio's tab relay posts each tab's own updates
  (`studio/src/book/store.ts:235-237` on origin/main: `relay` posts every update whose origin is not the channel;
  applied at `store.ts:191`). Part 1's server is not: Hocuspocus 4.8.0 broadcasts its own document's `update`
  event, that is the server's re-encoding of what it applied (`@hocuspocus/server` 4.8.0 dist,
  `hocuspocus-server.esm.js:513` `this.on("update", this.handleUpdate…)`, `:681-695` `broadcastUpdate`; read in
  the 2026-11-25 spike's installed copy). It does offer the raw incoming message before applying it
  (`beforeHandleMessage(connection, rawUpdate)`, `:460`).

## Approaches considered

1. **Typer side, knowledge from the incoming delete set (chosen).** Each studio rescues only its own letters,
   right after the remote change, before the writer's next keystroke. Sound everywhere; exact on the tab relay;
   in Part 1 completed by approach 4. Spike: every case passes (below).
2. **Typer side, text alone (no knowledge test).** Put back any of my letters that died with their block whenever
   the change rewrote their words. Rejected. Spike ablation: it put back a letter the other writer had seen and
   deleted on purpose (control C2), and it re-inserted text the other writer's change had already carried,
   duplicating it ("Last woprds of the chapter.rds of the chapter."; the limit probes likewise). A writer's own
   earlier typing in the session is "own" too, so every rebuild of a paragraph they wrote in would invite it.
3. **Deleter side ("dead on arrival").** The writer whose change deleted the block knows exactly that a letter
   arriving later was unseen. Rejected as the main design: the rescue arrives a round trip later, by which time
   the typer has typed on and the two inserts race for order (the letters can interleave); the rescued letters
   are written by the deleter (Part 4 would show them as the deleter's); it needs the deleter online. Kept in
   one form: the server does it (4).
4. **Server side, with the sender's own bytes (Part 1 complement, not spiked).** The server reads each incoming
   update's delete set from the raw message (`beforeHandleMessage`) and, after applying it, looks at the letters
   its own document deleted by cascade that the sender's delete set did not name: the sender never had them. It
   puts them back as the server writer, in the same broadcast window. The two rules never fire for one letter
   (DERIVED): the typer rescues when the server's broadcast does not name the letter, which happens only when
   the server did not hold it; the server rescues only letters it held. Not spiked; whether the server's rescue
   write lands in the same flush as the change (Hocuspocus `flushDelay: 0` coalesces one event-loop turn,
   `:701-716`) is not checked.
5. **Change what is sent** (a state vector with each change, or a server that forwards every update as its
   writer sent it). Rejected: the first sends something new; the second means changing Hocuspocus's broadcast
   path (no supported hook seen).
6. **Change how blocks are rebuilt.** Not possible for a heading: a Yjs `XmlElement`'s node name is fixed, so a
   type change is a new element. Yjs has no move for a join.

## The design (approach 1, with 4 in Part 1)

**Where.** In the caret keeper's extension (`studio/src/editor/caretKeeper.ts`), after the keeper, on every
remote transaction that touched the chapter: one pass, stores nothing, sends nothing but the ordinary edit that
puts letters back. The core (finding the letters, the words around them, the place in Yjs terms) is pure Yjs, so
the server can use the same code for approach 4; the editor half turns the place into a ProseMirror position.

**Which letters.** Only this editor's own, by the Y.Doc's client id: letters typed in this session (whether the
studio keeps one client id across reloads: not checked).
- *dead*: deleted in this transaction because a block above them was deleted in it;
- *stranded*: alive after it, while the letters on both sides of them were deleted in it (the split). The spike's
  first run had a false positive here (a run at the start of a block, with only one neighbour); both neighbours
  are now required.

**Knowledge gate (dead letters).** A dead letter is a candidate only when the incoming update's delete set does
not name it. The transport hands the rescue the bytes of the update it is applying, through one apply function
(today `store.ts:191`; in Part 1 the provider's apply, not checked where; the spike's `deliver`). No bytes: the
rescue does nothing for that change (`unknown`), never guesses. A stranded letter needs no gate (DERIVED): a
deletion of a stretch of text deletes every item of it the deleter has, so a letter that survived between two
deleted neighbours was not the deleter's to delete.

**Placement gate (both).** The words around the letters, as the other writer could have seen them (this writer's
affected letters left out, 24 letters each side), must be found in the text the transaction wrote, by the
keeper's own rule (`findInText`: both sides in full, or one side in full and not empty while the other reaches
the start or end of the written text). Several matches: the nearest to where the caret was (`nearestOf`). If the
change already holds the letters (they were copied), nothing is done (`carried`). Nothing found: nothing is done
(`unplaced`).

**The write.** One ProseMirror transaction in this writer's editor: dead letters inserted at the place, stranded
ones moved there, with the marks of the place (ProseMirror's `insertText` takes them from the position). It is
the writer's own edit, in their undo history. If the caret stood right after the letters, it is put right after
them again, so the writer's next keystroke follows.

**Report.** Per change, like `storage.caretKeeper.last`: rescued, moved, carried, vetoed (the other writer had
them), unplaced (their words were deleted), unknown (no bytes), and the time taken.

**Never:** another writer's letters (except the server, approach 4, which puts back letters on their writer's
behalf); text that was not typed (only the dead items' own characters, read before Yjs collects them: they are
still readable in `afterTransaction`, collection runs after it); a position the words do not give; a write
during an IME composition (it waits for `compositionend`; not spiked).

## Undo and redo

- **The writer undoes after a rescue** (OBSERVED, join case): one undo removed the rescued "n" together with the
  "xyz" typed after it; "abc", typed before the remote change, stayed. The rescue joins the writer's current
  undo step.
- **The other writer undoes its rebuild** (OBSERVED, a new finding): A makes the paragraph a heading, B types
  "XYZ" in the heading (A receives it), A undoes the heading. y-tiptap's undo deletes A's heading, and with it
  B's "XYZ"; the paragraph comes back without them. Today's main has the same exposure with two tabs (DERIVED:
  same editor, same Yjs). The typer cannot rescue these: A had the letters, so A's delete set names them. Only
  the undoer knows its transaction was an undo. **Design, not spiked:** in the undoer's own undo or redo
  transaction, other writers' letters deleted only because the undo deleted their block are put back at the
  matched place in what the undo wrote, inside the same transaction (Beuk owns the outer transaction:
  `wrapUndoInTransaction` in `studio/src/editor/positionMigrations.ts`; it wraps only once the binding has tried
  to write a record, so it needs extending). The spike's ablation, which has no gate, put "XYZ" back in the right
  place ("The broXYZwn fox"), so the placement holds; the undoer-side rule itself is untested.
- **The Yjs UndoManager bug** (yjs#823, 0A's bisect) is not touched by this design; whether rescued letters change
  its exposure is not checked. It stays a named Part 1 risk.

## Both writers at once; duplicates

- Each studio puts back only its own letters, so two studios never put back the same letter. Spike BOTH (each
  writer's own updates): A's "p" and B's "n", each lost to the other's heading, each back once.
- With full diffs instead (spike LIMIT, BOTH full): B's diff to A was computed after B had absorbed A's "p" into
  its deleted block, so it named "p", and A rightly did not put it back: "p" lost. This is the gate's limit
  (sound, not complete). In Part 1, approach 4 covers the server's share of it; a two-way catch-up between two
  studios directly does not occur in Part 1.
- **Two writers rebuild the same paragraph at once** (OBSERVED, no typing involved): both turn it into a heading;
  each deletes the paragraph and inserts its own heading; the book then holds the paragraph **twice**. This is not
  the rescue's, and today's main has it with two tabs (DERIVED). It is a Part 1 risk of its own; one idea, not
  designed: a deterministic "twin" rule (two blocks created in place of the same deleted block, with the same
  text: every studio deletes the one with the larger item id, so all agree without a message).

## Offline catch-up, server writers, RTL, performance

- **Offline catch-up**: the letters typed offline never left the device, so no delete set can name them; the
  catch-up's delete set is exact for them. Spike: one full diff (a sync step 2) after a heading, kept. In Part 1
  the order of the reconnect messages decides whether the server's diff to the writer is computed before the
  writer's own letters reach it: not checked; Part 1's tests must cover it.
- **Server writers** (the MCP, Aris, restore, through `openDirectConnection`): their change is the server's own
  transaction, so its bytes are exact. Spike: server heading and whole-chapter rewrite, letter kept, through a
  relay (S to A to B) that did not hold the letter. A related Part 1 point: a whole-section write made from a copy
  read earlier deletes what writers typed since; the rescue does not cover it (the server held those letters).
  The Part 1 write path should apply the change against the copy it was made from (three-way), not against the
  live text.
- **RTL**: the rescue works on Yjs text in logical order, as the keeper does; nothing in it depends on direction.
  Not spiked with Arabic or Hebrew text.
- **Performance** (OBSERVED, jsdom, 65,331-character chapter, 401 paragraphs): 200 remote keystrokes 400
  paragraphs away, no rescue work at all (a change that deleted nothing is skipped first). A whole-chapter
  rewrite with a letter in flight: rescue 4.54 ms and 8.77 ms (two runs), including its own write, against
  16.04 ms and 28.07 ms for B's apply of the rewrite. The spike decodes every delivered update's delete set; the
  design decodes lazily, only when an own letter died (not measured).

## The content is the writer's

The rescue only ever puts back characters a writer typed, read from their own deleted items, at the place their
own words give; it never makes up a position, never re-inserts what the other writer deleted having seen it
(controls C1 and C2), and says what it could not put back. Where it cannot know, it does nothing.

## Spike evidence (2026-11-26, jsdom, `caret-pair.ts`, y-tiptap 3.0.10 with the hold, Yjs 13.6.33)

Run 3 of `npx vitest run test/_spike-rescue.test.ts`: **30 tests, 27 passed, 3 failed**; the 3 are the predicted
LIMIT and ABLATION cases. In every case B typed "abc" (seen by A) or nothing, the link was cut, A (or S) made the
change, B typed "n" into the old block, the updates met, then B typed "xyz". Exact final text asserted.

| Case | Rescue (knowledge gate) | Ablation: no gate |
|---|---|---|
| join | pass: "…The broabcnxyzwn fox…" | pass |
| heading | pass: "…broabcnxyzwn…", heading kept | pass |
| split before B (stranded) | pass: "The ⏎broabcnxyzwn fox…" (moved) | pass |
| server heading (S to A to B) | pass | pass (A found its own text carried) |
| server whole-chapter rewrite | pass | pass on B |
| offline catch-up as one full diff | pass | pass |
| C1: A deletes the paragraph having seen "n" | pass: stays deleted (vetoed) | pass (unplaced) |
| C2: A, having seen "n", deletes it and makes a heading in one step | pass: stays deleted (vetoed) | **FAIL: "n" put back** |
| C3: A deletes the paragraph, "n" in flight | pass: "n" not put back, reported `unplaced` | pass |
| BOTH, each writer's own updates | pass: "n" once, "p" once | **FAIL: "rds of the chapter." duplicated** |
| LIMIT, BOTH as full diffs | **FAIL: "p" lost** (named by the absorbing diff) | — |
| LIMIT probe: deleter C never saw "n", relay A held it | "n" lost (probe, no assertion) | text corrupted |
| same, C's own bytes reach B | "n" kept | text corrupted |
| observe: both make the same paragraph a heading | the paragraph twice | — |
| observe: A undoes its heading after B typed "XYZ" in it | "XYZ" lost | "XYZ" put back |
| observe: B undoes after the rescue | "n" and "xyz" removed in one step | — |
| cost (above) | 0 reports for 200 keystrokes; 4.54 / 8.77 ms rewrite | — |

Not spiked: the server-side rule (4), the undoer-side rule, IME, RTL text, real browsers (the e2e red itself:
DERIVED to turn green, since the tab relay carries each tab's own bytes).

Spike history, stated: run 1 found two bugs in the spike itself (a stranded-run rule that fired with one
neighbour, and a wrong expected string, "wopords" for "woprds"); run 2 found a third, in the ablation only (its
"carried" check compared more than 24 letters of context, so long runs were re-inserted as duplicates). Each was
fixed before run 3; the gated rescue's outcomes were the same in runs 2 and 3. In the pair, A wrote the starting
text, so all of it is A's "own"; that is why the ablation's A side misbehaves so visibly.

## Open questions only V can answer

1. **A paragraph deleted while you typed in it** (C3): the other writer deleted the whole paragraph, never having
   seen what you typed into it at that moment. Put your letters back as a paragraph of their own where the
   deleted one stood, or let them go? My recommendation: put them back. It is what Yjs already does for text
   deleted around a letter typed at the same moment inside a paragraph, and Goal 1 says every keystroke survives;
   the other writer sees them appear and can delete them, now knowingly.
2. **Telling the writer.** When letters could not be put back (the other writer had them and deleted them, or
   their words are gone), should the studio say so ("3 letters you typed went with a change made at the same
   moment"), or stay quiet? My recommendation: say so, once, quietly, with the exact count, as the sync line
   does for changes waiting.
