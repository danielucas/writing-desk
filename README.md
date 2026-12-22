# Writing Desk

A personal Mac app for writing.

- **Focus mode** (⌘⇧F): only the page. The line you're writing stays in the middle of the window. ⌘+ and ⌘− change the text size, which is remembered separately from the normal view.
- **Library**: folders, tags and search (⌘K). Drag pieces onto either, or use the ⋯ menus.
- **Editor**: headings, lists, quotes, alignment, links, images with captions, footnotes (⌘⇧N). Markdown shortcuts such as `## ` and `- ` work.
- **Workshop** (⌘⇧E): copies the selected passage into its own window. The piece doesn't change until you merge.
- **Comments** (⌘⇧M) with replies, on text or images.
- **History**: a version every ten minutes while writing, on leaving a piece, before a merge or restore, and whenever you press ⌘S.
- **Log a bug or idea** (⌘⇧B): files a public GitHub issue here, labelled `bug` or `feature`.

## Where the writing lives

`~/Library/Application Support/com.daniel.writing-desk/`: `writing.sqlite` and an `images` folder. Nothing leaves the Mac unless you turn on backup.

**Settings** (⌘,) has the theme, typeface, text size, spelling, focus mode, backup, and updates with their release notes.

**Backup** (in Settings, or File → Backup…) keeps copies in a folder you pick, such as one in Dropbox. It runs within ten minutes of a change and when you quit. In that folder:

- `snapshots/`: the whole library, one file an hour. After a day only the last of each day is kept, and after 30 days the last of each month.
- `images/`: every image. None are ever removed.
- `Markdown/`: each piece as a readable file, in your folders. Changes made to these files don't come back into the app.

To go back to a snapshot, use the same panel. The library it replaces is kept on the Mac as `before-restore-….sqlite`, next to `writing.sqlite`. On a new Mac, choose the same backup folder, then restore.

## Working on it

```sh
pnpm install
pnpm tauri dev        # the app, on a separate development library
pnpm dev              # the interface alone, in a browser at localhost:1430
pnpm test             # editor, merge and diff tests
pnpm install-app      # build and copy to /Applications
```

Storage and backup tests: `cargo test` in `src-tauri`.

## Releasing

```sh
scripts/release.sh 0.2.0
```

It tests, builds, signs, tags and publishes to this repo's releases. Installed copies check there at launch and every six hours, and show the commit subjects since the last release as what's new, so write those for a reader.

Updates are signed with `~/.tauri/writing-desk.key`, and the script asks for its passphrase. Keep a copy of both somewhere safe: without them, installed copies can't be updated and have to be replaced by hand. A build downloaded from GitHub in a browser is blocked by macOS until you run `xattr -dr com.apple.quarantine "/Applications/Writing Desk.app"`. Updates from inside the app aren't.
