// The app is the web build; Rust only hosts the window and the dialog + fs plugins
// the project folder uses (src/store/tauriFs.ts). persisted-scope remembers the folders
// the user granted in the dialog, so the last project can reopen on the next start.
//
// Opening a .blk from the file manager: Windows / Linux start the app with the path as an
// argument; macOS sends an "opened" event (also while the app runs). Either way the file is
// added to the fs scope (so the web side may read and save it) and handed to the web side:
// `startup_file` at start, the "open-file" event later. On Windows / Linux a second double-click
// would start a second app: single-instance hands its file to the running window instead.
mod pdf;

use std::{path::PathBuf, sync::Mutex};
use tauri::{Emitter, Manager};
use tauri_plugin_fs::FsExt;

#[derive(Default)]
struct StartupFile(Mutex<Option<String>>);

fn is_scene(p: &PathBuf) -> bool {
  p.extension().is_some_and(|e| e.eq_ignore_ascii_case("blk")) && p.is_file()
}

/// Allow the web side to read / write this one file, and return it as a string path.
fn grant(app: &tauri::AppHandle, p: PathBuf) -> Option<String> {
  if !is_scene(&p) {
    return None;
  }
  app.fs_scope().allow_file(&p).ok()?;
  p.to_str().map(String::from)
}

/// Version history for a loose scene: let the web side write `_history/` next to a .blk it may already
/// read and write (opened in a dialog or from the file manager). Creates the folder and returns its path.
#[tauri::command]
fn allow_history(app: tauri::AppHandle, file: String) -> Result<String, String> {
  let p = PathBuf::from(&file);
  if !is_scene(&p) || !app.fs_scope().is_allowed(&p) {
    return Err(format!("{file} is not an open scene file"));
  }
  let dir = p.parent().ok_or("the file has no folder")?.join("_history");
  std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
  app.fs_scope().allow_directory(&dir, true).map_err(|e| e.to_string())?;
  dir.to_str().map(String::from).ok_or_else(|| "the folder path is not valid text".into())
}

/// The .blk the app was opened with (taken once), or None.
#[tauri::command]
fn startup_file(state: tauri::State<StartupFile>) -> Option<String> {
  state.0.lock().ok()?.take()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let builder = tauri::Builder::default();
  // Must be the first plugin. Runs in the already open app with the second start's arguments.
  #[cfg(desktop)]
  let builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
    if let Some(window) = app.get_webview_window("main") {
      let _ = window.unminimize();
      let _ = window.set_focus();
    }
    if let Some(file) = args.into_iter().skip(1).map(PathBuf::from).find(is_scene).and_then(|p| grant(app, p)) {
      let _ = app.emit("open-file", file);
    }
  }));
  builder
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_persisted_scope::init()) // after fs: it restores the fs scope
    .manage(StartupFile::default())
    .invoke_handler(tauri::generate_handler![startup_file, allow_history, pdf::print_to_pdf])
    .setup(|app| {
      // Windows / Linux: "BLOCKOUT.exe C:\path\scene.blk"
      if let Some(path) = std::env::args_os().skip(1).map(PathBuf::from).find(is_scene) {
        let file = grant(app.handle(), path);
        *app.state::<StartupFile>().0.lock().unwrap() = file;
      }
      Ok(())
    })
    .build(tauri::generate_context!())
    .expect("error while building BLOCKOUT")
    .run(|_app, _event| {
      // macOS: Finder "Open with" / double-click, before or after start.
      #[cfg(any(target_os = "macos", target_os = "ios"))]
      if let tauri::RunEvent::Opened { urls } = _event {
        for path in urls.iter().filter_map(|u| u.to_file_path().ok()) {
          if let Some(file) = grant(_app, path) {
            // Before the window has loaded nobody listens yet: keep it for startup_file too.
            *_app.state::<StartupFile>().0.lock().unwrap() = Some(file.clone());
            let _ = _app.emit("open-file", file);
          }
        }
      }
    });
}
