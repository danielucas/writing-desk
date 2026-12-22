# Writing Desk: notes for agents

macOS writing app. React 19 + TypeScript + Tailwind 4 + TipTap 3 in Tauri 2, with SQLite in Rust. Bundle id `com.daniel.writing-desk`. Commands are in README.md. Work is driven by the repo's GitHub issues (`gh issue list`). The repo is public: no personal details in code, commits or issues, and commit with the GitHub noreply address set in this repo's git config.

## Layout

| Path | Role |
|---|---|
| `src/desk.ts` | Everything the main window can do: save, open, versions, comments, workshops. Start here. |
| `src/store.ts` | zustand state, no logic |
| `src/editor/extensions.ts` | The document schema. Anything that opens stored writing must use it |
| `src/editor/passage.ts` | Branching a passage and merging it back. Pure and tested |
| `src/editor/Surface.tsx` | Writing surface shared by pieces and workshops |
| `src/editor/useTypewriter.ts` | Focus mode's centred line |
| `src/WorkshopWindow.tsx` | The workshop window |
| `src/lib/backend/` | `Backend` interface. `tauri.ts` is real, `browser.ts` is a localStorage stand-in for `pnpm dev` |
| `src-tauri/src/db.rs` | Schema and queries, tested |
| `src-tauri/src/backup.rs` | Snapshots, restore and thinning, tested. `markdown.rs` writes the readable copies |
| `src/components/settings/` | The Settings window, one file per panel. `parts.tsx` has the rows they share |
| `src/lib/look.ts` | Applies theme, typeface and line width to each window |
| `src/backup.ts`, `src/updates.ts` | The main window's side of backup and in-app updates |
| `src-tauri/src/feedback.rs` | Files issues through the `gh` CLI, so there's no token to store |

## Rules that aren't obvious

- **Only the main window changes a piece.** A workshop asks over `lib/bus.ts`; `mergeWorkshop` does the work, even for a piece that isn't open. That's why closing the main window only hides it.
- **Anchors live in the document** (comment and workshop marks, `workshopId`/`commentId` attributes); their rows live in SQLite. Highlights are switched on per id by `AnchorStyles`, so stale anchors in old versions are harmless.
- Opening, closing, merging and restoring go through `inTurn`. Saves go through `flush`. Don't write to a document outside those.
- A new setting goes in `Prefs` in `store.ts`, with a default. Saving it and keeping open windows in step is automatic.
- Use `focusText`, not TipTap's `.focus()`, when moving focus into the text: TipTap waits a frame, which loses keystrokes.
- Shortcuts belong to the native menu (`lib.rs`) in the app and to `lib/commands.ts` in the browser. Add to both.
- Debug builds use `…/com.daniel.writing-desk/dev`, never the real library.
- `db.rs` creates tables with IF NOT EXISTS. Changing an existing table needs a real migration: there is real writing in it.
- The live database never goes in a synced folder. Backups are finished files, renamed into place, and only files the app wrote are ever removed.
- Anything that restarts the app goes through `restartAfter`, which saves every window first.
- `scripts/release.sh` needs the signing key's passphrase, so Daniel runs it. Commit subjects are shown in the app as release notes.
- `createUpdaterArtifacts` is set only by the release script, because it makes a build fail without the key.
- After hot reload, `import('/src/desk.ts')` in the browser console can be a second copy of the module. Restart the dev server before scripting it.
