#!/usr/bin/env bash
# Cut a release: scripts/release.sh 0.2.0
#
# Builds and signs the app, then publishes it on this repo's GitHub releases, where installed copies
# look for updates. Commit subjects since the last release become the notes people see in the app.
# Nothing is committed, tagged or pushed until the build has worked.
set -euo pipefail
cd "$(dirname "$0")/.."

REPO="danielucas/writing-desk"
KEY="${WRITING_DESK_KEY:-$HOME/.tauri/writing-desk.key}"
BUNDLE="src-tauri/target/release/bundle/macos"
ASSET="Writing-Desk.app.tar.gz" # GitHub turns spaces in file names into dots

die() { echo "error: $*" >&2; exit 1; }
step() { printf '\n\033[1m▸ %s\033[0m\n' "$*"; }

VERSION="${1:-}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "usage: scripts/release.sh X.Y.Z"

step "Checking"
[[ -z "$(git status --porcelain)" ]] || die "there are uncommitted changes"
[[ "$(git branch --show-current)" == main ]] || die "releases are cut from main"
git fetch --quiet --tags origin
[[ -z "$(git log --oneline HEAD..origin/main)" ]] || die "GitHub has commits this Mac doesn't. Pull first"
! git rev-parse -q --verify "refs/tags/v$VERSION" >/dev/null || die "v$VERSION already exists"
PREV="$(git describe --tags --abbrev=0 --match 'v*' 2>/dev/null || true)"
[[ -z "$PREV" || "$(printf '%s\n' "${PREV#v}" "$VERSION" | sort -V | tail -1)" == "$VERSION" ]] || die "$VERSION is older than $PREV"
# Installed copies download without signing in, so a private repo would cut them off.
[[ "$(gh repo view "$REPO" --json visibility -q .visibility)" == PUBLIC ]] || die "$REPO is private, so the app couldn't download updates"
[[ -f "$KEY" ]] || die "no signing key. Make one with: pnpm tauri signer generate -w $KEY"
# Installed copies only accept updates signed by the key they were built with.
PUBKEY="$(node -p 'require("./src-tauri/tauri.conf.json").plugins.updater.pubkey')"
[[ "$PUBKEY" == "$(tr -d '\n' < "$KEY.pub")" ]] || die "the pubkey in tauri.conf.json isn't the one in $KEY.pub"

if [[ -z "${TAURI_SIGNING_PRIVATE_KEY_PASSWORD+set}" ]]; then
  read -rsp "Passphrase for the signing key: " TAURI_SIGNING_PRIVATE_KEY_PASSWORD; echo
fi
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
# Find out about a wrong passphrase now, not after the build.
echo probe > "$TMP/probe"
env -u TAURI_SIGNING_PRIVATE_KEY pnpm --silent tauri signer sign -f "$KEY" "$TMP/probe" </dev/null >"$TMP/log" 2>&1 \
  || die "the key wouldn't sign, so nothing was changed: $(cat "$TMP/log")"

pnpm lint
pnpm test
(cd src-tauri && cargo test --quiet)

step "Building $VERSION"
undo() { git checkout --quiet -- package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock; }
trap 'undo; rm -rf "$TMP"' EXIT
node - "$VERSION" <<'JS'
const fs = require("fs");
for (const file of ["package.json", "src-tauri/tauri.conf.json", "src-tauri/Cargo.toml"]) {
  const text = fs.readFileSync(file, "utf8");
  const field = /^(\s*"version": "|version = ")[^"]*/m;
  if (!field.test(text)) throw new Error(`No version in ${file}`);
  fs.writeFileSync(file, text.replace(field, `$1${process.argv[2]}`));
}
JS
rm -rf "$BUNDLE" # so an old signature can't be published with a new build
TAURI_SIGNING_PRIVATE_KEY="$KEY" pnpm tauri build --bundles app --config '{"bundle":{"createUpdaterArtifacts":true}}'
cp "$BUNDLE/Writing Desk.app.tar.gz" "$TMP/$ASSET"

if [[ -n "$PREV" ]]; then git log --no-merges --reverse --pretty='- %s' "$PREV"..HEAD > "$TMP/notes.md"; fi
[[ -s "$TMP/notes.md" ]] || echo "- First release" > "$TMP/notes.md"
node - "$VERSION" "$BUNDLE/Writing Desk.app.tar.gz.sig" "$TMP" "https://github.com/$REPO/releases/download/v$VERSION/$ASSET" <<'JS'
const fs = require("fs");
const [version, sig, dir, url] = process.argv.slice(2);
fs.writeFileSync(`${dir}/latest.json`, JSON.stringify({
  version,
  notes: fs.readFileSync(`${dir}/notes.md`, "utf8").trim(),
  pub_date: new Date().toISOString(),
  platforms: { "darwin-aarch64": { signature: fs.readFileSync(sig, "utf8").trim(), url } },
}, null, 2));
JS

step "Publishing v$VERSION"
git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock
git diff --cached --quiet || git commit --quiet -m "Release $VERSION"
trap 'rm -rf "$TMP"' EXIT
git tag -a "v$VERSION" -m "Writing Desk $VERSION"
git push --quiet --atomic origin main "v$VERSION"
gh release create "v$VERSION" --repo "$REPO" --verify-tag --title "Writing Desk $VERSION" --notes-file "$TMP/notes.md" "$TMP/$ASSET" "$TMP/latest.json" \
  || die "v$VERSION is tagged and pushed, but the release wasn't made. Delete the tag here and on GitHub, then run this again"
echo "Released. Open copies will offer it within six hours, or straight away from Check for Updates…"
