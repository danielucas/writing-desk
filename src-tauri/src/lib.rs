mod backup;
mod db;
mod feedback;
mod markdown;

use rusqlite::Connection;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::ipc::{InvokeBody, Request};
use tauri::menu::{Menu, MenuBuilder, MenuItem, PredefinedMenuItem, SubmenuBuilder};
use tauri::{AppHandle, Emitter, EventTarget, Manager, RunEvent, State, WindowEvent};

struct Db(Mutex<Connection>);
struct Images(PathBuf);
type Backup<'a> = State<'a, Arc<backup::Backup>>;

type Reply<T> = Result<T, String>;

fn s<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

/// `command!(name(args) -> T = db::function(args))` with the connection passed first.
macro_rules! command {
    ($name:ident($($arg:ident: $ty:ty),*) -> $ret:ty = |$c:ident| $body:expr) => {
        #[tauri::command]
        fn $name(db: State<Db>, $($arg: $ty),*) -> Reply<$ret> {
            #[allow(unused_mut)]
            let mut $c = db.0.lock().map_err(s)?;
            $body.map_err(s)
        }
    };
}

command!(library() -> db::Library = |c| db::library(&c));
command!(search(query: String) -> Vec<String> = |c| db::search(&c, &query));
command!(create_document(id: String, content: String, folder_id: Option<String>, tag_id: Option<String>) -> db::DocMeta
    = |c| db::create_document(&c, &id, &content, folder_id.as_deref(), tag_id.as_deref()));
command!(get_document(id: String) -> db::Document = |c| db::get_document(&c, &id));
command!(save_document(id: String, title: String, content: String, text: String, word_count: i64) -> db::DocMeta
    = |c| db::save_document(&mut c, &id, &title, &content, &text, word_count));
command!(move_document(id: String, folder_id: Option<String>) -> () = |c| db::move_document(&c, &id, folder_id.as_deref()));
command!(tag_document(id: String, tag_id: String, on: bool) -> () = |c| db::tag_document(&c, &id, &tag_id, on));
command!(trash_document(id: String, trashed: bool) -> () = |c| db::trash_document(&c, &id, trashed));
command!(save_folder(id: String, name: String, parent_id: Option<String>) -> () = |c| db::save_folder(&c, &id, &name, parent_id.as_deref()));
command!(delete_folder(id: String) -> () = |c| db::delete_folder(&mut c, &id));
command!(save_tag(id: String, name: String, color: String) -> () = |c| db::save_tag(&c, &id, &name, &color));
command!(delete_tag(id: String) -> () = |c| db::delete_tag(&c, &id));
command!(add_version(document_id: String, kind: String, label: Option<String>) -> bool = |c| db::add_version(&c, &document_id, &kind, label.as_deref()));
command!(versions(document_id: String) -> Vec<db::VersionMeta> = |c| db::versions(&c, &document_id));
command!(version(id: i64) -> db::Version = |c| db::version(&c, id));
command!(label_version(id: i64, label: Option<String>) -> () = |c| db::label_version(&c, id, label.as_deref()));
command!(comments(document_id: String) -> Vec<db::Comment> = |c| db::comments(&c, &document_id));
command!(add_comment(id: String, document_id: String, parent_id: Option<String>, body: String, quote: String) -> ()
    = |c| db::add_comment(&c, &id, &document_id, parent_id.as_deref(), &body, &quote));
command!(edit_comment(id: String, body: String) -> () = |c| db::edit_comment(&c, &id, &body));
command!(resolve_comment(id: String, resolved: bool) -> () = |c| db::resolve_comment(&c, &id, resolved));
command!(delete_comment(id: String) -> () = |c| db::delete_comment(&c, &id));
command!(workshops(document_id: String) -> Vec<db::Workshop> = |c| db::workshops(&c, &document_id));
command!(workshop(id: String) -> db::Workshop = |c| db::workshop(&c, &id));
command!(create_workshop(id: String, document_id: String, mode: String, base: String, excerpt: String) -> ()
    = |c| db::create_workshop(&c, &id, &document_id, &mode, &base, &excerpt));
command!(save_workshop(id: String, content: String) -> () = |c| db::save_workshop(&c, &id, &content));
command!(set_workshop_status(id: String, status: String) -> () = |c| db::set_workshop_status(&c, &id, &status));

/// Deletes a trashed piece for good, then any image no other piece still uses.
#[tauri::command]
fn delete_document(db: State<Db>, images: State<Images>, id: String) -> Reply<()> {
    let c = db.0.lock().map_err(s)?;
    db::delete_document(&c, &id).map_err(s)?;
    for file in std::fs::read_dir(&images.0).map_err(s)?.flatten() {
        let name = file.file_name().to_string_lossy().to_string();
        if !db::image_in_use(&c, &name).map_err(s)? {
            std::fs::remove_file(file.path()).map_err(s)?;
        }
    }
    Ok(())
}

/* ── images ── */

#[tauri::command]
fn image_dir(images: State<Images>) -> String {
    images.0.to_string_lossy().to_string()
}

/// Raw image bytes in the body, the file name (`<uuid>.<ext>`) in a header.
#[tauri::command]
fn save_image(images: State<Images>, request: Request) -> Reply<()> {
    let name = request.headers().get("x-name").and_then(|v| v.to_str().ok()).unwrap_or_default();
    let (stem, ext) = name.split_once('.').ok_or("Bad image name")?;
    let safe = !stem.is_empty() && stem.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    if !safe || !["png", "jpg", "gif", "webp", "avif", "heic", "tiff", "bmp"].contains(&ext) {
        return Err("That image type isn't supported".into());
    }
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected image data".into());
    };
    std::fs::write(images.0.join(name), bytes).map_err(s)
}

/* ── backup ── */

#[tauri::command]
fn backup_status(backup: Backup) -> backup::Status {
    backup.status()
}

#[tauri::command(async)]
fn choose_backup(backup: Backup, folder: Option<PathBuf>) -> Reply<()> {
    backup.choose(folder)?;
    backup.run()
}

#[tauri::command(async)]
fn backup_now(backup: Backup) -> Reply<()> {
    backup.run()
}

#[tauri::command(async)]
fn snapshots(backup: Backup) -> Reply<Vec<String>> {
    backup.snapshots()
}

/// The frontend restarts the app straight after, so nothing is left showing the old library.
#[tauri::command(async)]
fn restore_snapshot(db: State<Db>, backup: Backup, name: String) -> Reply<()> {
    let mut live = db.0.lock().map_err(s)?;
    backup.restore(&mut live, &name)
}

#[tauri::command]
fn show_backup(backup: Backup) -> Reply<()> {
    let folder = backup.folder().ok_or("No backup folder is set")?;
    std::process::Command::new("/usr/bin/open").arg(folder).spawn().map(|_| ()).map_err(s)
}

/// Backs up soon after launch, then within ten minutes of any change.
fn keep_backed_up(app: AppHandle, backup: Arc<backup::Backup>) {
    const EVERY: Duration = Duration::from_secs(10 * 60);
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(20));
        // `data_version` changes when any other connection writes, so this needs one of its own.
        let Ok(watch) = Connection::open(backup.live()) else { return };
        let version = || watch.pragma_query_value(None, "data_version", |r| r.get::<_, i64>(0)).unwrap_or(0);
        let mut done: Option<i64> = None;
        let mut last: Option<Instant> = None;
        loop {
            let now = version();
            if done != Some(now) && last.is_none_or(|t| t.elapsed() >= EVERY) {
                last = Some(Instant::now());
                if backup.run().is_ok() {
                    done = Some(now);
                }
                let _ = app.emit("backup:status", backup.status());
            }
            std::thread::sleep(Duration::from_secs(30));
        }
    });
}

/* ── app lifecycle ── */

#[tauri::command]
fn open_url(url: String) -> Reply<()> {
    if !["http://", "https://", "mailto:"].iter().any(|p| url.starts_with(p)) {
        return Err("Only web and mail links can be opened".into());
    }
    std::process::Command::new("/usr/bin/open").arg(url).spawn().map(|_| ()).map_err(s)
}

static BACKING_UP: AtomicBool = AtomicBool::new(false);

/// The frontend calls this once everything is saved.
#[tauri::command(async)]
fn quit(app: AppHandle, backup: Backup) {
    BACKING_UP.store(true, Ordering::Relaxed);
    let _ = backup.run();
    app.exit(0);
}

/// After an update or a restore. The frontend saves first.
#[tauri::command]
fn restart(app: AppHandle) {
    app.restart();
}

fn menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let item = |id: &str, text: &str, key: Option<&str>| MenuItem::with_id(app, id, text, true, key);
    let desk = SubmenuBuilder::new(app, "Writing Desk")
        .about(None)
        .separator()
        .item(&item("settings", "Settings…", Some("CmdOrCtrl+,"))?)
        .item(&item("update", "Check for Updates…", None)?)
        .item(&item("feedback", "Log a Bug or Idea…", Some("CmdOrCtrl+Shift+B"))?)
        .separator()
        .services()
        .separator()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        .item(&item("quit", "Quit Writing Desk", Some("CmdOrCtrl+Q"))?)
        .build()?;
    let file = SubmenuBuilder::new(app, "File")
        .item(&item("new", "New Piece", Some("CmdOrCtrl+N"))?)
        .item(&item("search", "Search Library", Some("CmdOrCtrl+K"))?)
        .separator()
        .item(&item("save-version", "Save a Version", Some("CmdOrCtrl+S"))?)
        .item(&item("backup", "Backup…", None)?)
        .separator()
        .item(&PredefinedMenuItem::close_window(app, None)?)
        .build()?;
    let edit = SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .separator()
        .item(&item("footnote", "Add Footnote", Some("CmdOrCtrl+Shift+N"))?)
        .item(&item("comment", "Comment on Selection", Some("CmdOrCtrl+Shift+M"))?)
        .item(&item("workshop", "Workshop Selection", Some("CmdOrCtrl+Shift+E"))?)
        .build()?;
    let view = SubmenuBuilder::new(app, "View")
        .item(&item("focus", "Focus Mode", Some("CmdOrCtrl+Shift+F"))?)
        .item(&item("sidebar", "Toggle Sidebar", Some("CmdOrCtrl+\\"))?)
        .separator()
        .item(&item("zoom-in", "Larger Text", Some("CmdOrCtrl+="))?)
        .item(&item("zoom-out", "Smaller Text", Some("CmdOrCtrl+-"))?)
        .item(&item("zoom-reset", "Default Text Size", Some("CmdOrCtrl+0"))?)
        .separator()
        .fullscreen()
        .build()?;
    let window = SubmenuBuilder::new(app, "Window").minimize().maximize().build()?;
    MenuBuilder::new(app).items(&[&desk, &file, &edit, &view, &window]).build()
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn on_menu(app: &AppHandle, id: &str) {
    if id == "quit" {
        // Every window flushes, main then calls `quit`. If it can't, quit anyway,
        // though a backup that has started gets a while longer.
        let _ = app.emit("app:quit", ());
        let app = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(1500));
            if BACKING_UP.load(Ordering::Relaxed) {
                std::thread::sleep(Duration::from_secs(10));
            }
            app.exit(0);
        });
        return;
    }
    // These open in the main window, even from a workshop.
    if ["settings", "backup", "update"].contains(&id) {
        show_main(app);
        let _ = app.emit_to(EventTarget::webview_window("main"), "menu", id);
        return;
    }
    let focused = app.webview_windows().into_values().find(|w| w.is_focused().unwrap_or(false));
    let label = match focused {
        Some(w) => w.label().to_string(),
        None => {
            show_main(app);
            "main".into()
        }
    };
    let _ = app.emit_to(EventTarget::webview_window(label), "menu", id);
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let mut dir = app.path().app_data_dir()?;
            if cfg!(debug_assertions) {
                // Development never touches real writing.
                dir = dir.join("dev");
            }
            let images = dir.join("images");
            std::fs::create_dir_all(&images)?;
            app.manage(Db(Mutex::new(db::open(&dir.join("writing.sqlite"))?)));
            app.manage(Images(images));
            let backup = Arc::new(backup::Backup::new(dir));
            app.manage(backup.clone());
            keep_backed_up(app.handle().clone(), backup);
            app.set_menu(menu(app.handle())?)?;
            app.on_menu_event(|app, event| on_menu(app, event.id().as_ref()));
            Ok(())
        })
        .on_window_event(|window, event| {
            // The main window owns every document, so closing it only hides it
            // (the Dock icon brings it back). Workshop windows close for real.
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    api.prevent_close();
                    if window.is_fullscreen().unwrap_or(false) {
                        let _ = window.set_fullscreen(false);
                    } else {
                        let _ = window.hide();
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            library, search, create_document, get_document, save_document, move_document, tag_document,
            trash_document, delete_document, save_folder, delete_folder, save_tag, delete_tag, add_version,
            versions, version, label_version, comments, add_comment, edit_comment, resolve_comment,
            delete_comment, workshops, workshop, create_workshop, save_workshop, set_workshop_status,
            image_dir, save_image, open_url, quit, restart, feedback::file_feedback,
            backup_status, choose_backup, backup_now, snapshots, restore_snapshot, show_backup
        ])
        .build(tauri::generate_context!())
        .expect("error while building Writing Desk")
        .run(|app, event| {
            if let RunEvent::Reopen { .. } = event {
                show_main(app);
            }
        });
}
