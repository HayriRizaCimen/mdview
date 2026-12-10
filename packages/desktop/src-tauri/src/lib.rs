//! mdview desktop: native side.
//!
//! - Opens files from argv (Windows/Linux), `RunEvent::Opened` (macOS) and from a
//!   second launch (single-instance plugin), and hands them to the webview.
//! - Reads markdown files and watches them for live reload.
//! - Grants the asset protocol access to each opened file's folder only, so
//!   relative images load without exposing the whole disk.

mod folder;
mod menu;
mod paths;

use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{mpsc, Mutex},
    time::Duration,
};

use notify::{
    self,
    event::{EventKind, ModifyKind},
    RecommendedWatcher, RecursiveMode, Watcher,
};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

const DEBOUNCE: Duration = Duration::from_millis(120);

/// Files larger than this are refused (a viewer, not an editor).
const MAX_FILE_BYTES: u64 = 20 * 1024 * 1024;

/// Paths that arrived before the webview was ready to receive events.
#[derive(Default)]
struct OpenQueue {
    ready: bool,
    pending: Vec<String>,
    pending_folder: Option<String>,
}

#[derive(Default)]
struct Watchers(Mutex<HashMap<PathBuf, RecommendedWatcher>>);

#[derive(Clone, Serialize)]
struct FileChanged {
    path: String,
    removed: bool,
}

fn path_string(p: &Path) -> String {
    p.to_string_lossy().into_owned()
}

/// Hands paths to the frontend, or queues them until it calls `take_pending_files`.
fn open_paths(app: &AppHandle, files: Vec<PathBuf>) {
    if files.is_empty() {
        return;
    }
    let files: Vec<String> = files.iter().map(|p| path_string(p)).collect();
    let queue = app.state::<Mutex<OpenQueue>>();
    let mut q = queue.lock().unwrap();
    if q.ready {
        let _ = app.emit("open-files", files);
    } else {
        q.pending.extend(files);
    }
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/// Folder mode from argv / a second launch (`mdview C:\notes`).
fn open_folder(app: &AppHandle, dir: PathBuf) {
    let dir = path_string(&dir);
    let queue = app.state::<Mutex<OpenQueue>>();
    let mut q = queue.lock().unwrap();
    if q.ready {
        let _ = app.emit("open-folder", dir);
    } else {
        q.pending_folder = Some(dir);
    }
}

#[tauri::command]
fn take_pending_folder(queue: State<'_, Mutex<OpenQueue>>) -> Option<String> {
    queue.lock().unwrap().pending_folder.take()
}

/// Called once by the frontend on startup: returns files from argv / early
/// macOS open events, and switches to event delivery from then on.
#[tauri::command]
fn take_pending_files(queue: State<'_, Mutex<OpenQueue>>) -> Vec<String> {
    let mut q = queue.lock().unwrap();
    q.ready = true;
    std::mem::take(&mut q.pending)
}

#[derive(Serialize)]
struct MarkdownFile {
    /// Canonical absolute path.
    path: String,
    content: String,
}

#[tauri::command]
fn read_markdown(app: AppHandle, path: String) -> Result<MarkdownFile, String> {
    let p = PathBuf::from(&path);
    let p = p.canonicalize().map(paths::strip_unc).map_err(|e| format!("{path}: {e}"))?;
    let meta = std::fs::metadata(&p).map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err(format!("{path}: not a file"));
    }
    if meta.len() > MAX_FILE_BYTES {
        return Err(format!("{path}: file is larger than {} MB", MAX_FILE_BYTES / 1024 / 1024));
    }
    let bytes = std::fs::read(&p).map_err(|e| e.to_string())?;
    let content = String::from_utf8_lossy(&bytes).into_owned();

    // Relative images (./img/a.png, ../assets/b.svg) are served via the asset protocol.
    // One level up is included for the common `docs/x.md` → `../images/` layout,
    // but never a whole drive / filesystem root.
    if let Some(dir) = p.parent() {
        let base = match dir.parent() {
            Some(up) if up.parent().is_some() => up,
            _ => dir,
        };
        let _ = app.asset_protocol_scope().allow_directory(base, true);
    }
    Ok(MarkdownFile { path: path_string(&p), content })
}

/// Watches one file. The parent directory is watched because editors and agents
/// often save via "write temp file + rename", which a file-level watch misses.
#[tauri::command]
fn watch_file(app: AppHandle, watchers: State<'_, Watchers>, path: String) -> Result<(), String> {
    let file = PathBuf::from(&path);
    let mut map = watchers.0.lock().unwrap();
    if map.contains_key(&file) {
        return Ok(());
    }
    let dir = file.parent().ok_or("no parent directory")?.to_path_buf();
    let target = file.clone();
    let (tx, rx) = mpsc::channel::<()>();

    let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        if let Ok(event) = res {
            if is_content_change(&event.kind) && event.paths.iter().any(|p| p == &target) {
                let _ = tx.send(());
            }
        }
    })
    .map_err(|e| e.to_string())?;
    watcher.watch(&dir, RecursiveMode::NonRecursive).map_err(|e| e.to_string())?;

    // Debounce: an editor save is often several events (truncate, write, rename).
    // The thread ends when the watcher (and with it `tx`) is dropped by unwatch_file.
    let handle = app.clone();
    let target = file.clone();
    std::thread::spawn(move || {
        while rx.recv().is_ok() {
            while rx.recv_timeout(DEBOUNCE).is_ok() {}
            let _ = handle.emit(
                "file-changed",
                FileChanged { path: path_string(&target), removed: !target.exists() },
            );
        }
    });
    map.insert(file, watcher);
    Ok(())
}

/// Only real content changes count. Reading the file ourselves produces
/// access events (inotify IN_OPEN / IN_CLOSE_NOWRITE) which must not trigger
/// a reload, or rendering would loop forever.
fn is_content_change(kind: &EventKind) -> bool {
    match kind {
        EventKind::Create(_) | EventKind::Remove(_) => true,
        EventKind::Modify(ModifyKind::Metadata(_)) => false,
        EventKind::Modify(_) => true,
        EventKind::Access(_) | EventKind::Any | EventKind::Other => false,
    }
}

#[tauri::command]
fn unwatch_file(watchers: State<'_, Watchers>, path: String) {
    watchers.0.lock().unwrap().remove(&PathBuf::from(path));
}

/// Folder mode: markdown files under `dir`. Also allows the asset protocol
/// for the folder so images in any of its documents load.
#[tauri::command]
fn list_markdown(app: AppHandle, dir: String) -> Result<Vec<String>, String> {
    let root = PathBuf::from(&dir).canonicalize().map(paths::strip_unc).map_err(|e| format!("{dir}: {e}"))?;
    if !root.is_dir() {
        return Err(format!("{dir}: not a folder"));
    }
    if root.parent().is_none() {
        return Err("A whole drive cannot be opened as a folder".into());
    }
    let _ = app.asset_protocol_scope().allow_directory(&root, true);
    Ok(folder::list_markdown(&root).iter().map(|p| path_string(p)).collect())
}

/// Splits dropped/forwarded paths into files and folders.
#[derive(Serialize)]
struct PathKinds {
    files: Vec<String>,
    dirs: Vec<String>,
}

#[tauri::command]
fn classify_paths(paths: Vec<String>) -> PathKinds {
    let mut k = PathKinds { files: vec![], dirs: vec![] };
    for p in paths {
        let pb = PathBuf::from(&p);
        if pb.is_dir() {
            k.dirs.push(p);
        } else if pb.is_file() {
            k.files.push(p);
        }
    }
    k
}

/// Writes an exported HTML file. Only .html/.htm targets are accepted: the
/// path comes from the save dialog, but the webview must not be able to use
/// this to write arbitrary files.
#[tauri::command]
fn save_html(path: String, contents: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !is_html_target(&p) {
        return Err("Only .html files can be written".into());
    }
    std::fs::write(&p, contents).map_err(|e| e.to_string())
}

fn is_html_target(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("html") || e.eq_ignore_ascii_case("htm"))
        .unwrap_or(false)
}

/// System print dialog (also "Save as PDF").
#[tauri::command]
fn print_page(window: tauri::WebviewWindow) -> Result<(), String> {
    window.print().map_err(|e| e.to_string())
}

/// File types offered in the Open dialog and registered as file associations.
#[tauri::command]
fn markdown_extensions() -> Vec<&'static str> {
    paths::MARKDOWN_EXTENSIONS.to_vec()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        // Must be registered first: a second launch forwards its argv here and exits.
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            let cwd = Path::new(&cwd);
            open_paths(app, paths::files_from_args(argv.iter(), cwd));
            if let Some(dir) = paths::dirs_from_args(argv.iter(), cwd).into_iter().next() {
                open_folder(app, dir);
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Mutex::new(OpenQueue::default()))
        .manage(Watchers::default())
        .invoke_handler(tauri::generate_handler![
            take_pending_files,
            take_pending_folder,
            read_markdown,
            watch_file,
            unwatch_file,
            markdown_extensions,
            list_markdown,
            classify_paths,
            save_html,
            print_page
        ])
        .on_menu_event(|app, event| {
            let _ = app.emit("menu", event.id().0.as_str());
        })
        .setup(|app| {
            let menu = menu::build(app.handle())?;
            #[cfg(target_os = "macos")]
            app.set_menu(menu)?;
            #[cfg(not(target_os = "macos"))]
            drop(menu);

            let cwd = std::env::current_dir().unwrap_or_default();
            open_paths(app.handle(), paths::files_from_args(std::env::args(), &cwd));
            if let Some(dir) = paths::dirs_from_args(std::env::args(), &cwd).into_iter().next() {
                open_folder(app.handle(), dir);
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building mdview");

    app.run(|_app, _event| {
        // macOS delivers double-clicked files as an event, not via argv.
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        if let tauri::RunEvent::Opened { urls } = _event {
            let files = urls
                .into_iter()
                .filter_map(|u| u.to_file_path().ok())
                .filter(|p| p.is_file())
                .collect();
            open_paths(_app, files);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use notify::event::{AccessKind, AccessMode, CreateKind, DataChange, MetadataKind, RenameMode};

    #[test]
    fn export_only_writes_html_files() {
        assert!(is_html_target(Path::new("/tmp/Rapor.html")));
        assert!(is_html_target(Path::new("C:/x/a.HTM")));
        for bad in ["/home/u/.bashrc", "/tmp/a.md", "/tmp/run.exe", "/tmp/html", "/tmp/a.html.exe"] {
            assert!(!is_html_target(Path::new(bad)), "{bad}");
        }
    }

    #[test]
    fn only_content_changes_trigger_reload() {
        assert!(is_content_change(&EventKind::Modify(ModifyKind::Data(DataChange::Any))));
        assert!(is_content_change(&EventKind::Modify(ModifyKind::Name(RenameMode::To))));
        assert!(is_content_change(&EventKind::Create(CreateKind::File)));
        assert!(!is_content_change(&EventKind::Access(AccessKind::Close(AccessMode::Read))));
        assert!(!is_content_change(&EventKind::Access(AccessKind::Open(AccessMode::Any))));
        assert!(!is_content_change(&EventKind::Modify(ModifyKind::Metadata(MetadataKind::AccessTime))));
    }
}
