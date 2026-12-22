//! Copies the library to a folder the writer picks, usually one that Dropbox syncs.
//!
//! The live database never lives there: a sync client can copy it halfway through a save.
//! What goes there is only ever a finished file, written beside its final name and then renamed.
//!
//!   snapshots/2026-12-22 07h.sqlite.gz   everything, one an hour, thinned out with age
//!   images/                              every image any snapshot might need
//!   Markdown/<folder>/<title>.md         each piece as it is now, readable without the app

use crate::{db, markdown};
use flate2::{read::GzDecoder, write::GzEncoder, Compression};
use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::hash::{Hash, Hasher};
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const NAME: &str = "Writing Desk Backup";
const SUFFIX: &str = ".sqlite.gz";
/// The files under Markdown/ that this app wrote, so it never removes one it didn't.
const MANIFEST: &str = ".written-by-writing-desk.json";

type Reply<T> = Result<T, String>;

/// `backup.json` in the data folder.
#[derive(Default, Clone, Serialize, Deserialize)]
#[serde(default)]
struct Settings {
    folder: Option<PathBuf>,
    last_at: Option<i64>,
    /// Of the last snapshot's contents, so an unchanged library isn't written again.
    last_hash: Option<u64>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    folder: Option<String>,
    last_at: Option<i64>,
    error: Option<String>,
}

pub struct Backup {
    data: PathBuf,
    settings: Mutex<Settings>,
    error: Mutex<Option<String>>,
    /// One at a time: the timer, the button and quitting can all ask.
    running: Mutex<()>,
}

fn at<E: std::fmt::Display>(what: &str) -> impl FnOnce(E) -> String + '_ {
    move |e| format!("{what}: {e}")
}

impl Backup {
    pub fn new(data: PathBuf) -> Self {
        let settings = fs::read(data.join("backup.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        Backup { data, settings: Mutex::new(settings), error: Mutex::new(None), running: Mutex::new(()) }
    }

    pub fn live(&self) -> PathBuf {
        self.data.join("writing.sqlite")
    }

    pub fn folder(&self) -> Option<PathBuf> {
        self.settings.lock().unwrap().folder.clone()
    }

    pub fn status(&self) -> Status {
        let s = self.settings.lock().unwrap().clone();
        Status {
            folder: s.folder.map(|f| f.to_string_lossy().into_owned()),
            last_at: s.last_at,
            error: self.error.lock().unwrap().clone(),
        }
    }

    fn keep(&self, change: impl FnOnce(&mut Settings)) -> Reply<()> {
        let mut s = self.settings.lock().unwrap();
        change(&mut s);
        put(&self.data.join("backup.json"), &serde_json::to_vec_pretty(&*s).map_err(|e| e.to_string())?)
    }

    /// Backs up into a folder of its own inside the one picked. `None` turns backup off.
    pub fn choose(&self, picked: Option<PathBuf>) -> Reply<()> {
        let folder = match picked {
            Some(p) if p.ends_with(NAME) => Some(p),
            Some(p) => Some(p.join(NAME)),
            None => None,
        };
        if let Some(f) = &folder {
            fs::create_dir_all(f).map_err(at("That folder can't be written to"))?;
        }
        *self.error.lock().unwrap() = None;
        self.keep(|s| *s = Settings { folder, ..Settings::default() })
    }

    /// Does nothing without a folder, or when nothing has changed.
    pub fn run(&self) -> Reply<()> {
        let _one = self.running.lock().unwrap();
        let out = self.back_up();
        *self.error.lock().unwrap() = out.as_ref().err().cloned();
        out
    }

    fn back_up(&self) -> Reply<()> {
        let Settings { folder: Some(folder), last_hash, .. } = self.settings.lock().unwrap().clone() else {
            return Ok(());
        };
        // Recreating it would quietly back up to nowhere once Dropbox is moved or removed.
        if !folder.is_dir() {
            return Err(format!("The backup folder isn't there any more: {}", folder.display()));
        }
        let copy = self.data.join("backup.tmp.sqlite");
        let c = read_only(&self.live())?;
        // An empty library has nothing to lose, but could overwrite a good backup made on another Mac.
        if c.query_row("SELECT count(*) FROM documents", [], |r| r.get::<_, i64>(0)).map_err(|e| e.to_string())? == 0 {
            return Ok(());
        }
        snapshot(&c, &copy)?;
        let bytes = fs::read(&copy).map_err(at("Couldn't read the snapshot"))?;
        let mut h = std::hash::DefaultHasher::new();
        bytes.hash(&mut h);
        let hash = h.finish();
        if last_hash != Some(hash) {
            let c = read_only(&copy)?;
            let day = |sql: &str| c.query_row(&format!("SELECT strftime({sql})"), [], |r| r.get::<_, String>(0)).map_err(|e| e.to_string());
            // Images first, so no snapshot ever refers to one that isn't there yet.
            copy_missing(&self.data.join("images"), &folder.join("images"))?;
            let shots = folder.join("snapshots");
            fs::create_dir_all(&shots).map_err(at("Couldn't make the snapshots folder"))?;
            let mut gz = GzEncoder::new(Vec::new(), Compression::default());
            io::copy(&mut bytes.as_slice(), &mut gz).map_err(|e| e.to_string())?;
            put(&shots.join(day("'%Y-%m-%d %Hh', 'now', 'localtime'")? + SUFFIX), &gz.finish().map_err(|e| e.to_string())?)?;
            for old in thin(names(&shots)?, &day("'%Y-%m-%d', 'now', 'localtime', '-1 day'")?, &day("'%Y-%m-%d', 'now', 'localtime', '-30 days'")?) {
                fs::remove_file(shots.join(old)).map_err(at("Couldn't clear out an old snapshot"))?;
            }
            write_markdown(&c, &folder.join("Markdown"))?;
        }
        let _ = fs::remove_file(&copy);
        self.keep(|s| {
            s.last_at = Some(db::now());
            s.last_hash = Some(hash);
        })
    }

    /// Newest first. The name is also the date.
    pub fn snapshots(&self) -> Reply<Vec<String>> {
        let Some(folder) = self.folder() else { return Ok(Vec::new()) };
        let shots = folder.join("snapshots");
        if !shots.is_dir() {
            return Ok(Vec::new());
        }
        Ok(names(&shots)?.into_iter().rev().collect())
    }

    /// Replaces the whole library with a snapshot. What was there is kept beside it first.
    pub fn restore(&self, live: &mut Connection, name: &str) -> Reply<()> {
        let _one = self.running.lock().unwrap();
        let folder = self.folder().ok_or("No backup folder is set")?;
        if !is_snapshot(name) {
            return Err("That isn't a snapshot".into());
        }
        let copy = self.data.join("restore.tmp.sqlite");
        let file = fs::File::open(folder.join("snapshots").join(name)).map_err(at("Couldn't open that snapshot"))?;
        let mut out = fs::File::create(&copy).map_err(|e| e.to_string())?;
        io::copy(&mut GzDecoder::new(file), &mut out).map_err(at("That snapshot is damaged"))?;
        drop(out);
        let from = read_only(&copy)?;
        let sound: String = from.query_row("PRAGMA integrity_check", [], |r| r.get(0)).map_err(at("That snapshot is damaged"))?;
        if sound != "ok" {
            return Err("That snapshot is damaged".into());
        }
        let pieces: i64 = from.query_row("SELECT count(*) FROM documents", [], |r| r.get(0)).map_err(at("That isn't a Writing Desk snapshot"))?;
        if pieces == 0 {
            return Err("That snapshot is empty".into());
        }

        let had = live.query_row("SELECT count(*) FROM documents", [], |r| r.get::<_, i64>(0)).map_err(|e| e.to_string())?;
        if had > 0 {
            snapshot(live, &self.data.join(format!("before-restore-{}.sqlite", db::now())))?;
        }
        copy_missing(&folder.join("images"), &self.data.join("images"))?;
        let step = std::time::Duration::ZERO;
        rusqlite::backup::Backup::new(&from, live)
            .and_then(|b| b.run_to_completion(1000, step, None))
            .map_err(at("Couldn't restore"))?;
        drop(from);
        let _ = fs::remove_file(&copy);
        Ok(())
    }
}

/* ── files ── */

fn read_only(path: &Path) -> Reply<Connection> {
    Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(at("Couldn't read the library"))
}

/// A complete, tidy copy that is safe to take while the app is writing.
fn snapshot(c: &Connection, to: &Path) -> Reply<()> {
    let _ = fs::remove_file(to);
    c.execute("VACUUM INTO ?1", [to.to_string_lossy()]).map(|_| ()).map_err(at("Couldn't take a snapshot"))
}

/// Whole or not at all: a sync client must never see half a file.
fn put(path: &Path, bytes: &[u8]) -> Reply<()> {
    let tmp = path.with_file_name(format!(".{}.tmp", path.file_name().unwrap_or_default().to_string_lossy()));
    let what = format!("Couldn't write {}", path.display());
    fs::write(&tmp, bytes).and_then(|()| fs::rename(&tmp, path)).map_err(at(&what))
}

fn copy_missing(from: &Path, to: &Path) -> Reply<()> {
    if !from.is_dir() {
        return Ok(());
    }
    fs::create_dir_all(to).map_err(at("Couldn't make the images folder"))?;
    for f in fs::read_dir(from).map_err(at("Couldn't read the images"))?.flatten() {
        let name = f.file_name();
        if !name.to_string_lossy().starts_with('.') && !to.join(&name).exists() {
            put(&to.join(&name), &fs::read(f.path()).map_err(at("Couldn't read an image"))?)?;
        }
    }
    Ok(())
}

/// Exactly `2026-12-22 07h.sqlite.gz`. A sync client's conflicted copies don't match, and are left alone.
fn is_snapshot(name: &str) -> bool {
    name.strip_suffix(SUFFIX).is_some_and(|s| {
        s.len() == 14 && s.bytes().zip(b"dddd-dd-dd ddh").all(|(c, want)| if *want == b'd' { c.is_ascii_digit() } else { c == *want })
    })
}

fn names(shots: &Path) -> Reply<Vec<String>> {
    let mut all: Vec<String> = fs::read_dir(shots)
        .map_err(at("Couldn't read the snapshots"))?
        .flatten()
        .map(|f| f.file_name().to_string_lossy().into_owned())
        .filter(|n| is_snapshot(n))
        .collect();
    all.sort();
    Ok(all)
}

/// Which to remove: keep everything since `recent`, then the last of each day since `month_ago`,
/// then the last of each month for good. `names` is oldest first.
fn thin(names: Vec<String>, recent: &str, month_ago: &str) -> Vec<String> {
    let slot = |n: &str| match &n[..10] {
        day if day >= recent => n.to_string(),
        day if day >= month_ago => day.to_string(),
        day => day[..7].to_string(),
    };
    let last: HashMap<String, String> = names.iter().map(|n| (slot(n), n.clone())).collect();
    names.into_iter().filter(|n| last[&slot(n)] != *n).collect()
}

/* ── readable copies ── */

fn safe_name(name: &str) -> String {
    let clean: String = name.chars().map(|c| if c.is_control() || "/\\:*?\"<>|".contains(c) { '-' } else { c }).collect();
    let short: String = clean.trim().trim_start_matches('.').chars().take(80).collect();
    let short = short.trim().trim_end_matches('.');
    if short.is_empty() { "Untitled".into() } else { short.into() }
}

fn write_markdown(c: &Connection, root: &Path) -> Reply<()> {
    let sql = |e: rusqlite::Error| e.to_string();
    let lib = db::library(c).map_err(sql)?;
    let folders: HashMap<&str, &db::Folder> = lib.folders.iter().map(|f| (f.id.as_str(), f)).collect();
    let mut docs: Vec<_> = lib.documents.iter().filter(|d| d.trashed_at.is_none()).collect();
    // Oldest first, so of two pieces with one title it's always the newer that gets the number.
    docs.sort_by_key(|d| d.created_at);

    fs::create_dir_all(root).map_err(at("Couldn't make the Markdown folder"))?;
    let mut taken = HashSet::new();
    let mut written = Vec::new();
    for d in docs {
        let mut path = Vec::new();
        let mut next = d.folder_id.as_deref();
        while let Some(f) = next.and_then(|id| folders.get(id)) {
            path.insert(0, safe_name(&f.name));
            next = f.parent_id.as_deref();
        }
        let up = "../".repeat(path.len() + 1);
        let dir = path.join("/");
        let title = safe_name(&d.title);
        let file = (1..)
            .map(|n| if n == 1 { format!("{title}.md") } else { format!("{title} {n}.md") })
            .map(|f| if dir.is_empty() { f } else { format!("{dir}/{f}") })
            .find(|f| taken.insert(f.to_lowercase()))
            .unwrap();
        let content = serde_json::from_str(&db::get_document(c, &d.id).map_err(sql)?.content).map_err(|e| e.to_string())?;
        let text = markdown::piece(&d.title, &content).replace(markdown::IMAGES, &format!("{up}images"));
        let full = root.join(&file);
        if fs::read(&full).ok().as_deref() != Some(text.as_bytes()) {
            fs::create_dir_all(full.parent().unwrap()).map_err(at("Couldn't make a folder"))?;
            put(&full, text.as_bytes())?;
        }
        written.push(file);
    }

    let manifest = root.join(MANIFEST);
    let before: Vec<String> = fs::read(&manifest).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    let mut stale: Vec<&String> = before.iter().filter(|f| !taken.contains(&f.to_lowercase()) && !f.split('/').any(|p| p == "..")).collect();
    stale.sort_by_key(|f| std::cmp::Reverse(f.len()));
    for f in stale {
        let _ = fs::remove_file(root.join(f));
        // Folders go too once they're empty; `remove_dir` refuses otherwise.
        for dir in Path::new(f).ancestors().skip(1).filter(|p| !p.as_os_str().is_empty()) {
            let _ = fs::remove_dir(root.join(dir));
        }
    }
    put(&manifest, &serde_json::to_vec(&written).map_err(|e| e.to_string())?)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A data folder with one piece in it, and somewhere to back up to.
    fn desk(test: &str) -> (Backup, Connection, PathBuf) {
        let root = std::env::temp_dir().join(format!("writing-desk-{test}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("data/images")).unwrap();
        fs::create_dir_all(root.join("cloud")).unwrap();
        let b = Backup::new(root.join("data"));
        let c = db::open(&b.live()).unwrap();
        b.choose(Some(root.join("cloud"))).unwrap();
        (b, c, root)
    }

    fn write(c: &mut Connection, id: &str, title: &str, text: &str, folder: Option<&str>) {
        let doc = format!(r#"{{"type":"doc","content":[{{"type":"paragraph","content":[{{"type":"text","text":"{text}"}}]}}]}}"#);
        if db::get_document(c, id).is_err() {
            db::create_document(c, id, &doc, folder, None).unwrap();
        }
        db::save_document(c, id, title, &doc, text, 1).unwrap();
    }

    #[test]
    fn a_backup_restores_everything_and_keeps_what_it_replaced() {
        let (b, mut c, root) = desk("restore");
        fs::write(root.join("data/images/a.png"), b"png").unwrap();
        write(&mut c, "d", "First", "the good draft", None);
        b.run().unwrap();
        let shots = b.snapshots().unwrap();
        assert_eq!(shots.len(), 1);

        write(&mut c, "d", "First", "ruined", None);
        write(&mut c, "e", "Second", "new", None);
        fs::remove_file(root.join("data/images/a.png")).unwrap();
        b.restore(&mut c, &shots[0]).unwrap();
        assert_eq!(db::library(&c).unwrap().documents.len(), 1);
        assert!(db::get_document(&c, "d").unwrap().content.contains("the good draft"));
        assert!(root.join("data/images/a.png").exists());
        // Still a working, writable library.
        write(&mut c, "d", "First", "carrying on", None);

        let kept = fs::read_dir(root.join("data")).unwrap().flatten().find(|f| f.file_name().to_string_lossy().starts_with("before-restore-")).unwrap();
        assert_eq!(db::library(&read_only(&kept.path()).unwrap()).unwrap().documents.len(), 2);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn nothing_is_written_when_nothing_changed_or_the_library_is_empty() {
        let (b, mut c, root) = desk("unchanged");
        b.run().unwrap();
        assert!(b.snapshots().unwrap().is_empty());
        assert!(b.status().last_at.is_none());
        write(&mut c, "d", "T", "one", None);
        b.run().unwrap();
        let shot = root.join("cloud").join(NAME).join("snapshots").join(&b.snapshots().unwrap()[0]);
        fs::remove_file(&shot).unwrap();
        b.run().unwrap();
        assert!(!shot.exists());
        write(&mut c, "d", "T", "two", None);
        b.run().unwrap();
        assert_eq!(b.snapshots().unwrap().len(), 1);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_missing_folder_or_damaged_snapshot_is_an_error_and_changes_nothing() {
        let (b, mut c, root) = desk("broken");
        write(&mut c, "d", "T", "one", None);
        b.run().unwrap();
        let name = b.snapshots().unwrap().remove(0);
        let home = root.join("cloud").join(NAME);
        let shot = home.join("snapshots").join(&name);
        let good = fs::read(&shot).unwrap();
        fs::write(&shot, &good[..good.len() / 2]).unwrap();
        assert!(b.restore(&mut c, &name).is_err());
        assert!(b.restore(&mut c, "../../data/writing.sqlite").is_err());
        assert_eq!(db::library(&c).unwrap().documents.len(), 1);
        fs::remove_dir_all(&home).unwrap();
        assert!(b.run().is_err());
        assert!(b.status().error.is_some());
        assert!(!home.exists());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn readable_copies_follow_folders_and_only_ever_remove_their_own() {
        let (b, mut c, root) = desk("markdown");
        let md = root.join("cloud").join(NAME).join("Markdown");
        db::save_folder(&c, "f", "Essays", None).unwrap();
        db::save_folder(&c, "g", "Old/new", Some("f")).unwrap();
        write(&mut c, "a", "Same", "x", Some("g"));
        c.execute("UPDATE documents SET created_at = 0", []).unwrap();
        write(&mut c, "b", "same", "y", Some("g"));
        b.run().unwrap();
        assert_eq!(fs::read_to_string(md.join("Essays/Old-new/Same.md")).unwrap(), "# Same\n\nx\n");
        assert!(md.join("Essays/Old-new/same 2.md").exists());

        fs::write(md.join("mine.md"), "not the app's").unwrap();
        db::move_document(&c, "a", None).unwrap();
        db::trash_document(&c, "b", true).unwrap();
        b.run().unwrap();
        assert!(md.join("Same.md").exists() && md.join("mine.md").exists());
        assert!(!md.join("Essays").exists());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn old_snapshots_thin_out() {
        let all: Vec<String> = ["2026-10-01 09h", "2026-10-30 09h", "2026-12-01 08h", "2026-12-01 21h", "2026-12-21 09h", "2026-12-21 10h", "2026-12-22 07h"]
            .iter().map(|s| format!("{s}{SUFFIX}")).collect();
        assert!(all.iter().all(|n| is_snapshot(n)));
        assert!(!is_snapshot("2026-12-22 07h (conflicted copy).sqlite.gz"));
        assert_eq!(thin(all.clone(), "2026-12-21", "2026-11-22"), vec![all[0].clone(), all[2].clone()]);
    }
}
