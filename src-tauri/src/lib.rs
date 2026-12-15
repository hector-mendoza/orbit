use std::path::PathBuf;
use std::sync::Mutex;

use serde::Serialize;
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::TrayIconBuilder,
    Emitter, Manager, Wry,
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_notification::{NotificationExt, PermissionState};

mod skins_catalog;
use skins_catalog::{DEFAULT_SKIN, SKINS};

/// States that may trigger an OS notification when listed in `notify_on`.
const NOTIFY_STATES: &[&str] = &["done", "waiting"];

const SUPPORT_URL: &str = "https://buymeacoffee.com/hectormendoza";

/// Tray check items, kept so the ticks can be updated when the skin changes from
/// anywhere — the tray itself, or a right-click on the window.
struct SkinMenu(Mutex<Vec<(String, CheckMenuItem<Wry>)>>);

/// Pin-to-edge tray checks (none / left / right / top / bottom).
struct DockEdgeMenu(Mutex<Vec<(String, CheckMenuItem<Wry>)>>);

const DOCK_EDGE_ITEMS: [(&str, &str); 5] = [
    ("none", "Free (unpinned)"),
    ("left", "Left"),
    ("right", "Right"),
    ("top", "Top"),
    ("bottom", "Bottom"),
];

fn sync_dock_edge_menu(app: &tauri::AppHandle, edge: &str) {
    // Tray only offers cardinal edges + Free; corner docks clear all ticks.
    let check = matches!(edge, "none" | "left" | "right" | "top" | "bottom").then_some(edge);
    if let Some(menu) = app.try_state::<DockEdgeMenu>() {
        if let Ok(items) = menu.0.lock() {
            for (id, item) in items.iter() {
                let _ = item.set_checked(check == Some(id.as_str()));
            }
        }
    }
}

/// Freshest status record plus a little metadata the UI needs.
/// The winning source id lives only on `status.source`. Merge stamps a missing id from
/// the file stem and canonicalizes it (`claude` and `claude-code` are one source).
#[derive(Serialize)]
pub struct StatusPayload {
    /// Parsed JSON object from the status file, or null if missing/unreadable/invalid.
    status: Option<serde_json::Value>,
    /// Wall-clock seconds since the file was last modified. Used as a fallback when the
    /// status file has no usable `timestamp` field.
    age_secs: Option<u64>,
    /// Absolute path we looked at, surfaced for debugging in the devtools console.
    path: String,
}

/// HOME on unix, USERPROFILE on Windows — the status file lives in the same place the
/// hook script writes it, so this has to agree with the shell script on every platform.
fn home_dir() -> PathBuf {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .unwrap_or_default()
}

fn orb_dir() -> PathBuf {
    home_dir().join(".claude-orb")
}

fn status_path() -> PathBuf {
    orb_dir().join("status.json")
}

fn sources_dir() -> PathBuf {
    orb_dir().join("sources")
}

/// Orbit timestamps are always RFC3339 UTC (`…T…Z`); lexicographic order matches time order.
fn timestamp_sort_key(raw: &serde_json::Value) -> String {
    raw.get("timestamp")
        .and_then(|t| t.as_str())
        .map(str::to_owned)
        .unwrap_or_default()
}

/// Hook ids and `sources/<id>.json` stems the glyph flash compares.
/// `claude` and `claude-code` are the same writer.
fn normalize_source_id(raw: &str) -> String {
    let folded = raw.trim().to_ascii_lowercase();
    match folded.as_str() {
        "claude" | "claude-code" => "claude-code".to_string(),
        _ => folded,
    }
}

/// Prefer the record's own `source`, else the `sources/<id>.json` file stem,
/// and store the canonical id on the record. This is the only alias table.
fn ensure_status_source(value: &mut serde_json::Value, file_source: Option<&str>) {
    let from_record = value
        .get("source")
        .and_then(|s| s.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned);
    let raw = from_record.or_else(|| {
        file_source
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_owned)
    });
    let Some(raw) = raw else {
        return;
    };
    if let Some(obj) = value.as_object_mut() {
        obj.insert(
            "source".to_string(),
            serde_json::Value::String(normalize_source_id(&raw)),
        );
    }
}

#[cfg(test)]
fn status_source_id(value: &serde_json::Value) -> Option<String> {
    value
        .get("source")
        .and_then(|s| s.as_str())
        .map(normalize_source_id)
        .filter(|s| !s.is_empty())
}

/// Merge per-source status files and legacy status.json, returning the freshest record.
fn read_merged_status() -> Option<serde_json::Value> {
    let mut best: Option<(String, serde_json::Value)> = None;

    let mut consider = |mut value: serde_json::Value, file_source: Option<&str>| {
        ensure_status_source(&mut value, file_source);
        let ts = timestamp_sort_key(&value);
        let replace = match &best {
            None => true,
            Some((bts, _)) => ts >= *bts,
        };
        if replace {
            best = Some((ts, value));
        }
    };

    if let Ok(entries) = std::fs::read_dir(sources_dir()) {
        for ent in entries.flatten() {
            let path = ent.path();
            if path.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }
            let stem = path.file_stem().and_then(|s| s.to_str()).map(str::to_owned);
            if let Ok(raw) = std::fs::read_to_string(&path) {
                if let Ok(value) = serde_json::from_str::<serde_json::Value>(&raw) {
                    consider(value, stem.as_deref());
                }
            }
        }
    }

    if let Ok(raw) = std::fs::read_to_string(status_path()) {
        if let Ok(value) = serde_json::from_str::<serde_json::Value>(&raw) {
            consider(value, None);
        }
    }

    best.map(|(_, v)| v)
}

fn config_path() -> PathBuf {
    orb_dir().join("config.json")
}

fn read_config() -> serde_json::Map<String, serde_json::Value> {
    std::fs::read_to_string(config_path())
        .ok()
        .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
        .and_then(|v| v.as_object().cloned())
        .unwrap_or_default()
}

/// Merge a single key, so writing one setting can't clobber the others.
fn write_config_key(key: &str, value: serde_json::Value) {
    if std::fs::create_dir_all(orb_dir()).is_err() {
        return;
    }
    let mut cfg = read_config();
    cfg.insert(key.to_string(), value);
    if let Ok(body) = serde_json::to_string(&cfg) {
        let _ = std::fs::write(config_path(), format!("{body}\n"));
    }
}

fn read_skin() -> String {
    read_config()
        .get("skin")
        .and_then(|s| s.as_str())
        .map(str::to_owned)
        .filter(|s| SKINS.iter().any(|(id, _)| id == s))
        .unwrap_or_else(|| DEFAULT_SKIN.to_string())
}

fn write_skin(name: &str) {
    write_config_key("skin", serde_json::Value::String(name.to_string()));
}

const COLOR_ROLES: [&str; 3] = ["primary", "secondary", "accent"];

/// Studio overrides are `#rrggbb` only. Anything else is dropped so a bad
/// write cannot stick in config.json.
fn normalize_hex(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.len() != 7 || !trimmed.starts_with('#') {
        return None;
    }
    if !trimmed[1..].chars().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    Some(trimmed.to_ascii_lowercase())
}

fn normalize_skin_colors(
    value: &serde_json::Value,
) -> Option<serde_json::Map<String, serde_json::Value>> {
    let obj = value.as_object()?;
    let mut out = serde_json::Map::new();
    for role in COLOR_ROLES {
        let Some(raw) = obj.get(role).and_then(|v| v.as_str()) else {
            continue;
        };
        let Some(hex) = normalize_hex(raw) else {
            continue;
        };
        out.insert(role.to_string(), serde_json::Value::String(hex));
    }
    Some(out)
}

/// `colors` is `{ skinId: { primary?, secondary?, accent? } }`. Unknown skins
/// are ignored so a removed look does not come back as a stray override.
fn read_color_overrides() -> serde_json::Map<String, serde_json::Value> {
    let Some(raw) = read_config().get("colors").cloned() else {
        return serde_json::Map::new();
    };
    let Some(obj) = raw.as_object() else {
        return serde_json::Map::new();
    };
    let mut out = serde_json::Map::new();
    for (skin, value) in obj {
        if !SKINS.iter().any(|(id, _)| id == skin) {
            continue;
        }
        if let Some(map) = normalize_skin_colors(value) {
            if !map.is_empty() {
                out.insert(skin.clone(), serde_json::Value::Object(map));
            }
        }
    }
    out
}

fn write_skin_colors(skin: &str, colors: &serde_json::Value) {
    if !SKINS.iter().any(|(id, _)| *id == skin) {
        return;
    }
    let mut all = read_color_overrides();
    match normalize_skin_colors(colors) {
        Some(map) if !map.is_empty() => {
            all.insert(skin.to_string(), serde_json::Value::Object(map));
        }
        _ => {
            all.remove(skin);
        }
    }
    write_config_key("colors", serde_json::Value::Object(all));
}

#[tauri::command]
fn get_colors() -> serde_json::Value {
    serde_json::Value::Object(read_color_overrides())
}

/// Replace one skin's overrides. An empty object deletes that skin's entry.
#[tauri::command]
fn set_skin_colors(skin: String, colors: serde_json::Value) {
    write_skin_colors(&skin, &colors);
}

fn read_bool(key: &str, default: bool) -> bool {
    read_config()
        .get(key)
        .and_then(|v| v.as_bool())
        .unwrap_or(default)
}

fn read_notify_on() -> Vec<String> {
    read_config()
        .get("notify_on")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str())
                .filter(|s| NOTIFY_STATES.contains(s))
                .map(str::to_owned)
                .collect::<Vec<_>>()
        })
        .unwrap_or_default()
}

fn write_notify_on(states: &[String]) {
    let cleaned: Vec<serde_json::Value> = states
        .iter()
        .filter(|s| NOTIFY_STATES.contains(&s.as_str()))
        .map(|s| serde_json::Value::String(s.clone()))
        .collect();
    write_config_key("notify_on", serde_json::Value::Array(cleaned));
}

fn notify_on_enabled(state: &str) -> bool {
    read_notify_on().iter().any(|s| s == state)
}

/// Ask only when the user turns a notify tray item on — never on launch.
fn ensure_notify_permission(app: &tauri::AppHandle) {
    match app.notification().permission_state() {
        Ok(PermissionState::Granted) => {}
        _ => {
            if let Err(err) = app.notification().request_permission() {
                eprintln!("notification permission request failed: {err}");
            }
        }
    }
}

fn is_valid_dock_edge(edge: &str) -> bool {
    matches!(
        edge,
        "none"
            | "left"
            | "right"
            | "top"
            | "bottom"
            | "top-left"
            | "top-right"
            | "bottom-left"
            | "bottom-right"
    )
}

fn read_dock_edge() -> String {
    read_config()
        .get("dock_edge")
        .and_then(|v| v.as_str())
        .map(str::to_owned)
        .filter(|s| is_valid_dock_edge(s))
        .unwrap_or_else(|| "none".to_string())
}

/// Full cwd of the most recent session, as recorded by the hook script.
fn status_cwd() -> Option<String> {
    let value = read_merged_status()?;
    value
        .get("cwd")
        .and_then(|c| c.as_str())
        .map(str::to_owned)
        .filter(|c| !c.is_empty())
}

/// Validated project directory from the freshest status record.
fn project_cwd_path() -> Result<(String, PathBuf), String> {
    let cwd = status_cwd().ok_or_else(|| "no project recorded yet".to_string())?;
    let path = PathBuf::from(&cwd);
    if !path.is_dir() {
        return Err(format!("not a directory: {cwd}"));
    }
    Ok((cwd, path))
}

/// Copy plain text via the OS clipboard helper (no shell interpolation of `text`).
fn copy_text_to_clipboard(text: &str) -> Result<(), String> {
    use std::io::Write;
    use std::process::{Command, Stdio};

    #[cfg(target_os = "macos")]
    let mut child = Command::new("pbcopy")
        .stdin(Stdio::piped())
        .spawn()
        .map_err(|e| format!("pbcopy: {e}"))?;

    #[cfg(target_os = "windows")]
    let mut child = Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "Set-Clipboard -Value ([Console]::In.ReadToEnd())",
        ])
        .stdin(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Set-Clipboard: {e}"))?;

    #[cfg(all(unix, not(target_os = "macos")))]
    let mut child = {
        let try_bin = |bin: &str, args: &[&str]| {
            Command::new(bin)
                .args(args)
                .stdin(Stdio::piped())
                .spawn()
                .ok()
        };
        try_bin("wl-copy", &[])
            .or_else(|| try_bin("xclip", &["-selection", "clipboard"]))
            .or_else(|| try_bin("xsel", &["--clipboard", "--input"]))
            .ok_or_else(|| "no clipboard helper (wl-copy, xclip, or xsel)".to_string())?
    };

    {
        let stdin = child
            .stdin
            .as_mut()
            .ok_or_else(|| "clipboard stdin unavailable".to_string())?;
        stdin
            .write_all(text.as_bytes())
            .map_err(|e| format!("clipboard write: {e}"))?;
    }
    let status = child.wait().map_err(|e| format!("clipboard wait: {e}"))?;
    if status.success() {
        Ok(())
    } else {
        Err("clipboard helper failed".to_string())
    }
}

/// Opens the most recent session's project directory in an editor.
///
/// Preference order: an `editor` set in config.json, then Cursor, then VS Code, then
/// whatever the OS does with a folder (Finder / Explorer / xdg-open). Paths are passed
/// as arguments to a known binary — never through a shell — so a project path with
/// spaces or shell metacharacters can't be misinterpreted.
// The per-OS blocks below each end in an explicit `return`. Clippy flags the last one as
// needless because on any single target the others are compiled away — but dropping it
// breaks the other targets, so the lint is wrong here rather than the code.
#[allow(clippy::needless_return)]
#[tauri::command]
fn open_project() -> Result<String, String> {
    let (_cwd, path) = project_cwd_path()?;

    let preferred = read_config()
        .get("editor")
        .and_then(|e| e.as_str())
        .map(str::to_owned);

    #[cfg(target_os = "macos")]
    {
        let candidates: Vec<String> = match preferred {
            Some(name) => vec![name],
            None => vec!["Cursor".to_string(), "Visual Studio Code".to_string()],
        };
        for app in &candidates {
            if !PathBuf::from(format!("/Applications/{app}.app")).exists() {
                continue;
            }
            if std::process::Command::new("open")
                .arg("-a")
                .arg(app)
                .arg(&path)
                .spawn()
                .is_ok()
            {
                return Ok(app.clone());
            }
        }
        std::process::Command::new("open")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok("Finder".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        for bin in preferred
            .into_iter()
            .chain(["cursor".into(), "code".into()])
        {
            if std::process::Command::new(&bin).arg(&path).spawn().is_ok() {
                return Ok(bin);
            }
        }
        std::process::Command::new("explorer")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok("Explorer".to_string());
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        for bin in preferred
            .into_iter()
            .chain(["cursor".into(), "code".into()])
        {
            if std::process::Command::new(&bin).arg(&path).spawn().is_ok() {
                return Ok(bin);
            }
        }
        std::process::Command::new("xdg-open")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok("xdg-open".to_string());
    }
}

/// Reveal the project folder in Finder / Explorer / the desktop file manager.
/// Unlike `open_project`, this never launches an editor.
#[allow(clippy::needless_return)]
#[tauri::command]
fn reveal_project() -> Result<String, String> {
    let (_cwd, path) = project_cwd_path()?;

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok("Finder".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok("Explorer".to_string());
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok("file manager".to_string());
    }
}

/// Copy the freshest session cwd to the system clipboard.
#[tauri::command]
fn copy_project_path() -> Result<String, String> {
    let (cwd, _path) = project_cwd_path()?;
    copy_text_to_clipboard(&cwd)?;
    Ok(cwd)
}

#[tauri::command]
fn read_status() -> StatusPayload {
    let path = status_path();
    let path_str = path.to_string_lossy().to_string();

    let age_secs = std::fs::metadata(&path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.elapsed().ok())
        .map(|d| d.as_secs());

    let status = read_merged_status();

    StatusPayload {
        status,
        age_secs,
        path: path_str,
    }
}

#[tauri::command]
fn get_skin() -> String {
    read_skin()
}

/// Frontend writes a small JSON dump here so we can diagnose blank-pet issues without Web Inspector.
#[tauri::command]
fn write_ui_debug(payload: serde_json::Value) -> Result<(), String> {
    let dir = orb_dir();
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join("ui-debug.json");
    let body = serde_json::to_vec_pretty(&payload).map_err(|e| e.to_string())?;
    std::fs::write(path, body).map_err(|e| e.to_string())
}

/// Persists the skin, syncs the tray ticks, and tells the window to switch.
#[tauri::command]
fn set_skin(app: tauri::AppHandle, name: String) {
    if !SKINS.iter().any(|(id, _)| *id == name) {
        return;
    }
    write_skin(&name);

    if let Some(menu) = app.try_state::<SkinMenu>() {
        if let Ok(items) = menu.0.lock() {
            for (id, item) in items.iter() {
                let _ = item.set_checked(*id == name);
            }
        }
    }

    let _ = app.emit("skin-changed", name);
}

#[tauri::command]
fn get_compact() -> bool {
    read_bool("compact", false)
}

#[tauri::command]
fn set_compact(app: tauri::AppHandle, enabled: bool) {
    if read_bool("compact", false) == enabled {
        return;
    }
    write_config_key("compact", serde_json::Value::Bool(enabled));
    let _ = app.emit("compact-changed", enabled);
}

#[tauri::command]
fn get_sounds() -> bool {
    read_bool("sounds", false)
}

#[tauri::command]
fn set_sounds(app: tauri::AppHandle, enabled: bool) {
    if read_bool("sounds", false) == enabled {
        return;
    }
    write_config_key("sounds", serde_json::Value::Bool(enabled));
    let _ = app.emit("sounds-changed", enabled);
}

#[tauri::command]
fn get_notify_on() -> Vec<String> {
    read_notify_on()
}

#[tauri::command]
fn set_notify_on_state(app: tauri::AppHandle, state: String, enabled: bool) {
    if !NOTIFY_STATES.contains(&state.as_str()) {
        return;
    }
    let mut list = read_notify_on();
    let currently = list.iter().any(|s| s == &state);
    if currently == enabled {
        return;
    }
    if enabled {
        ensure_notify_permission(&app);
        list.push(state);
    } else {
        list.retain(|s| s != &state);
    }
    write_notify_on(&list);
    let _ = app.emit("notify-on-changed", list);
}

/// Show a native OS notification for a status transition (frontend gates transitions).
#[tauri::command]
fn notify_status(app: tauri::AppHandle, state: String) {
    if !notify_on_enabled(&state) {
        return;
    }
    let (title, body) = match state.as_str() {
        "done" => ("Orbit", "Agent finished"),
        "waiting" => ("Orbit", "Waiting for you"),
        _ => return,
    };
    if let Err(err) = app.notification().builder().title(title).body(body).show() {
        eprintln!("notify_status failed: {err}");
    }
}

#[tauri::command]
fn get_dock_edge() -> String {
    read_dock_edge()
}

#[tauri::command]
fn set_dock_edge(app: tauri::AppHandle, edge: String) {
    if !is_valid_dock_edge(&edge) {
        return;
    }
    if read_dock_edge() == edge {
        sync_dock_edge_menu(&app, &edge);
        return;
    }
    write_config_key("dock_edge", serde_json::Value::String(edge.clone()));
    sync_dock_edge_menu(&app, &edge);
    let _ = app.emit("dock-edge-changed", edge);
}

#[tauri::command]
fn quit(app: tauri::AppHandle) {
    app.exit(0);
}

/// Opens the Buy Me a Coffee page in the default browser.
///
/// Same approach as `open_project`: spawn a known binary with the URL as an argument,
/// never a shell string, so the constant URL can't pick up metacharacters from elsewhere.
fn open_support_url() {
    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("open").arg(SUPPORT_URL).spawn();
    }

    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("cmd")
            .args(["/C", "start", "", SUPPORT_URL])
            .spawn();
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let _ = std::process::Command::new("xdg-open")
            .arg(SUPPORT_URL)
            .spawn();
    }
}

fn set_autostart(app: &tauri::AppHandle, enabled: bool) -> bool {
    let manager = app.autolaunch();
    let result = if enabled {
        manager.enable()
    } else {
        manager.disable()
    };
    if let Err(err) = result {
        eprintln!("autostart toggle failed: {err}");
    }
    manager.is_enabled().unwrap_or(false)
}

/// Show or hide the orb window and keep the tray item's label in sync.
///
/// The item reads "Hide orb" while the window is up, and "Show orb" while it's
/// hidden, so the tray is always the way back without quitting.
fn set_orb_visible(app: &tauri::AppHandle, item: &MenuItem<Wry>, visible: bool) {
    let Some(w) = app.get_webview_window("orb") else {
        return;
    };
    if visible {
        let _ = w.show();
        let _ = w.set_always_on_top(true);
        let _ = item.set_text("Hide orb");
    } else {
        let _ = w.hide();
        let _ = item.set_text("Show orb");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            read_status,
            get_skin,
            set_skin,
            get_colors,
            set_skin_colors,
            open_project,
            reveal_project,
            copy_project_path,
            get_compact,
            set_compact,
            get_sounds,
            set_sounds,
            get_notify_on,
            set_notify_on_state,
            notify_status,
            get_dock_edge,
            set_dock_edge,
            write_ui_debug,
            quit
        ])
        .setup(|app| {
            // Agent app: tray only, no Dock icon and no menu bar.
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            let current = read_skin();

            // The window has no decorations and is hidden from the dock/taskbar, so the
            // tray is the only reliable way to quit, hide, re-find, or restyle the orb.
            let mut skin_items = Vec::new();
            for &(id, label) in SKINS {
                skin_items.push((
                    id.to_string(),
                    CheckMenuItem::with_id(
                        app,
                        format!("skin:{id}"),
                        label,
                        true,
                        id == current,
                        None::<&str>,
                    )?,
                ));
            }
            let color_studio =
                MenuItem::with_id(app, "color-studio", "Color studio", true, None::<&str>)?;
            let skin_sep = PredefinedMenuItem::separator(app)?;
            let mut skin_refs: Vec<&dyn tauri::menu::IsMenuItem<Wry>> =
                vec![&color_studio, &skin_sep];
            for (_, item) in &skin_items {
                skin_refs.push(item);
            }
            let skin_menu = Submenu::with_items(app, "Look", true, &skin_refs)?;

            let launch_on = app.autolaunch().is_enabled().unwrap_or(false);
            let login_item = CheckMenuItem::with_id(
                app,
                "login",
                "Open at Login",
                true,
                launch_on,
                None::<&str>,
            )?;

            let compact_on = read_bool("compact", false);
            let compact_item = CheckMenuItem::with_id(
                app,
                "compact",
                "Compact size",
                true,
                compact_on,
                None::<&str>,
            )?;

            let sounds_on = read_bool("sounds", false);
            let sounds_item =
                CheckMenuItem::with_id(app, "sounds", "Play chime", true, sounds_on, None::<&str>)?;
            let notify_list = read_notify_on();
            let notify_done_item = CheckMenuItem::with_id(
                app,
                "notify-done",
                "Notify on done",
                true,
                notify_list.iter().any(|s| s == "done"),
                None::<&str>,
            )?;
            let notify_waiting_item = CheckMenuItem::with_id(
                app,
                "notify-waiting",
                "Notify on waiting",
                true,
                notify_list.iter().any(|s| s == "waiting"),
                None::<&str>,
            )?;

            let current_edge = read_dock_edge();
            let tray_edge = match current_edge.as_str() {
                "left" | "right" | "top" | "bottom" | "none" => current_edge.as_str(),
                _ => "none",
            };
            let mut edge_items = Vec::new();
            for (id, label) in DOCK_EDGE_ITEMS {
                edge_items.push((
                    id.to_string(),
                    CheckMenuItem::with_id(
                        app,
                        format!("dock:{id}"),
                        label,
                        true,
                        id == tray_edge,
                        None::<&str>,
                    )?,
                ));
            }
            let edge_refs: Vec<&dyn tauri::menu::IsMenuItem<Wry>> = edge_items
                .iter()
                .map(|(_, item)| item as &dyn tauri::menu::IsMenuItem<Wry>)
                .collect();
            let pin_menu = Submenu::with_items(app, "Pin to edge", true, &edge_refs)?;

            // Click-action extras (keep this block contiguous — other tray work lands nearby).
            let open_project_item =
                MenuItem::with_id(app, "open-project", "Open project", true, None::<&str>)?;
            #[cfg(target_os = "macos")]
            let reveal_label = "Reveal in Finder";
            #[cfg(target_os = "windows")]
            let reveal_label = "Reveal in Explorer";
            #[cfg(all(unix, not(target_os = "macos")))]
            let reveal_label = "Reveal in file manager";
            let reveal_project_item =
                MenuItem::with_id(app, "reveal-project", reveal_label, true, None::<&str>)?;
            let copy_path_item =
                MenuItem::with_id(app, "copy-path", "Copy path", true, None::<&str>)?;
            let poke_item = MenuItem::with_id(app, "poke", "Poke", true, None::<&str>)?;

            let show = MenuItem::with_id(app, "toggle-visible", "Hide orb", true, None::<&str>)?;
            let coffee = MenuItem::with_id(app, "coffee", "Buy me a coffee", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Orbit", true, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let sep_actions = PredefinedMenuItem::separator(app)?;
            let sep_alerts = PredefinedMenuItem::separator(app)?;
            let sep_support = PredefinedMenuItem::separator(app)?;
            let menu = Menu::with_items(
                app,
                &[
                    &skin_menu,
                    &sep,
                    &open_project_item,
                    &reveal_project_item,
                    &copy_path_item,
                    &poke_item,
                    &sep_actions,
                    &compact_item,
                    &pin_menu,
                    &login_item,
                    &sep_alerts,
                    &sounds_item,
                    &notify_done_item,
                    &notify_waiting_item,
                    &show,
                    &sep_support,
                    &coffee,
                    &quit_item,
                ],
            )?;

            app.manage(SkinMenu(Mutex::new(skin_items)));
            app.manage(DockEdgeMenu(Mutex::new(edge_items)));

            let login_toggle = login_item.clone();
            let compact_toggle = compact_item.clone();
            let sounds_toggle = sounds_item.clone();
            let notify_done_toggle = notify_done_item.clone();
            let notify_waiting_toggle = notify_waiting_item.clone();
            let show_toggle = show.clone();
            let mut tray = TrayIconBuilder::new()
                .icon_as_template(true)
                .tooltip("Orbit")
                .menu(&menu)
                .show_menu_on_left_click(true)
                .on_menu_event(move |app, event| {
                    let id = event.id.as_ref();
                    if let Some(name) = id.strip_prefix("skin:") {
                        set_skin(app.clone(), name.to_string());
                        return;
                    }
                    if id == "color-studio" {
                        if let Some(w) = app.get_webview_window("orb") {
                            if !w.is_visible().unwrap_or(true) {
                                set_orb_visible(app, &show_toggle, true);
                            } else {
                                let _ = w.show();
                                let _ = w.set_always_on_top(true);
                            }
                            let _ = w.set_focus();
                        }
                        let _ = app.emit("open-color-studio", "open");
                        return;
                    }
                    if let Some(edge) = id.strip_prefix("dock:") {
                        set_dock_edge(app.clone(), edge.to_string());
                        return;
                    }
                    match id {
                        "open-project" => match open_project() {
                            Ok(opened) => {
                                let _ = app.emit("flash-hud", format!("opening {opened}"));
                            }
                            Err(_) => {
                                let _ = app.emit("flash-hud", "no project");
                            }
                        },
                        "reveal-project" => match reveal_project() {
                            Ok(where_) => {
                                let _ = app.emit("flash-hud", format!("reveal {where_}"));
                            }
                            Err(_) => {
                                let _ = app.emit("flash-hud", "no project");
                            }
                        },
                        "copy-path" => match copy_project_path() {
                            Ok(_) => {
                                let _ = app.emit("flash-hud", "copied path");
                            }
                            Err(_) => {
                                let _ = app.emit("flash-hud", "no project");
                            }
                        },
                        "poke" => {
                            let _ = app.emit("poke-avatar", ());
                        }
                        "login" => {
                            // Derive intent from the real login-item state rather than the
                            // checkbox: a native check item toggles itself on click, so
                            // reading it here would give the opposite of what was wanted.
                            let currently = app.autolaunch().is_enabled().unwrap_or(false);
                            let actual = set_autostart(app, !currently);
                            // Sync the tick to what actually happened, not what was asked.
                            let _ = login_toggle.set_checked(actual);
                        }
                        "compact" => {
                            let currently = read_bool("compact", false);
                            let next = !currently;
                            set_compact(app.clone(), next);
                            let _ = compact_toggle.set_checked(next);
                        }
                        "sounds" => {
                            let currently = read_bool("sounds", false);
                            let next = !currently;
                            set_sounds(app.clone(), next);
                            let _ = sounds_toggle.set_checked(next);
                        }
                        "notify-done" => {
                            let next = !notify_on_enabled("done");
                            set_notify_on_state(app.clone(), "done".to_string(), next);
                            let _ = notify_done_toggle.set_checked(notify_on_enabled("done"));
                        }
                        "notify-waiting" => {
                            let next = !notify_on_enabled("waiting");
                            set_notify_on_state(app.clone(), "waiting".to_string(), next);
                            let _ = notify_waiting_toggle.set_checked(notify_on_enabled("waiting"));
                        }
                        "quit" => app.exit(0),
                        "coffee" => open_support_url(),
                        "toggle-visible" => {
                            if let Some(w) = app.get_webview_window("orb") {
                                let visible = w.is_visible().unwrap_or(true);
                                set_orb_visible(app, &show_toggle, !visible);
                            }
                        }
                        _ => {}
                    }
                });

            // The menu bar gets its own asset: eyes only, on transparency. The app icon
            // is a filled navy plate, which template mode would flatten into a solid
            // black blob. Falls back to the window icon if that asset ever fails to load.
            match tauri::image::Image::from_bytes(include_bytes!("../icons/tray@2x.png")) {
                Ok(icon) => tray = tray.icon(icon),
                Err(err) => {
                    eprintln!("tray icon failed to load: {err}");
                    if let Some(icon) = app.default_window_icon().cloned() {
                        tray = tray.icon(icon);
                    }
                }
            }
            tray.build(app)?;

            if let Some(w) = app.get_webview_window("orb") {
                // Belt and braces: keep the orb above full-screen-ish app windows too.
                let _ = w.set_always_on_top(true);
                #[cfg(target_os = "macos")]
                let _ = w.set_visible_on_all_workspaces(true);
                // Ensure the webview clear color is fully transparent (not opaque black).
                let _ = w
                    .as_ref()
                    .window()
                    .set_background_color(Some(tauri::window::Color(0, 0, 0, 0)));

                // Park it in the top-right of the current monitor. Computed at runtime so
                // it lands correctly on any display size, rather than hardcoded coordinates.
                if let (Ok(Some(monitor)), Ok(size)) = (w.current_monitor(), w.outer_size()) {
                    let area = monitor.size();
                    let origin = monitor.position();
                    let scale = monitor.scale_factor();
                    let margin = (16.0 * scale).round() as i32;
                    // Clear the menu bar on macOS; a plain margin elsewhere.
                    let top = if cfg!(target_os = "macos") {
                        (32.0 * scale).round() as i32
                    } else {
                        margin
                    };
                    let x = origin.x + area.width as i32 - size.width as i32 - margin;
                    let y = origin.y + top;
                    let _ = w.set_position(tauri::PhysicalPosition::new(x, y));
                }
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Orbit");
}

#[cfg(test)]
mod status_source_tests {
    use super::{ensure_status_source, status_source_id};

    #[test]
    fn stamps_missing_source_from_file_stem() {
        let mut value = serde_json::json!({
            "state": "working",
            "timestamp": "2026-01-01T00:00:00Z"
        });
        ensure_status_source(&mut value, Some("cursor"));
        assert_eq!(status_source_id(&value).as_deref(), Some("cursor"));
    }

    #[test]
    fn keeps_explicit_source_over_file_stem() {
        let mut value = serde_json::json!({
            "state": "waiting",
            "source": "claude-code",
            "timestamp": "2026-01-01T00:00:00Z"
        });
        ensure_status_source(&mut value, Some("cursor"));
        assert_eq!(status_source_id(&value).as_deref(), Some("claude-code"));
    }

    #[test]
    fn blank_source_is_treated_as_missing() {
        let mut value = serde_json::json!({
            "state": "idle",
            "source": "  ",
            "timestamp": "2026-01-01T00:00:00Z"
        });
        ensure_status_source(&mut value, Some("claude-code"));
        assert_eq!(status_source_id(&value).as_deref(), Some("claude-code"));
    }

    #[test]
    fn folds_claude_alias_even_when_the_record_already_has_one() {
        let mut value = serde_json::json!({
            "state": "working",
            "source": " Claude ",
            "timestamp": "2026-01-01T00:00:00Z"
        });
        // The record wins over the file stem, then the alias is folded.
        ensure_status_source(&mut value, Some("cursor"));
        assert_eq!(
            value.get("source").and_then(|s| s.as_str()),
            Some("claude-code")
        );
        assert_eq!(status_source_id(&value).as_deref(), Some("claude-code"));
    }

    #[test]
    fn folds_claude_file_stem_when_the_record_has_no_source() {
        let mut value = serde_json::json!({
            "state": "waiting",
            "timestamp": "2026-01-01T00:00:00Z"
        });
        ensure_status_source(&mut value, Some("claude"));
        assert_eq!(status_source_id(&value).as_deref(), Some("claude-code"));
    }
}

#[cfg(test)]
mod color_tests {
    use super::{normalize_hex, normalize_skin_colors};

    #[test]
    fn hex_accepts_rrggbb_only() {
        assert_eq!(normalize_hex("#AbCDef"), Some("#abcdef".to_string()));
        assert_eq!(normalize_hex("  #00ff00"), Some("#00ff00".to_string()));
        assert!(normalize_hex("#fff").is_none());
        assert!(normalize_hex("abcdef").is_none());
        assert!(normalize_hex("#gg0000").is_none());
    }

    #[test]
    fn skin_colors_drop_unknown_roles_and_bad_values() {
        let raw = serde_json::json!({
            "primary": "#FF00AA",
            "nope": "#112233",
            "accent": "red",
            "secondary": null
        });
        let map = normalize_skin_colors(&raw).expect("object");
        assert_eq!(map.get("primary").and_then(|v| v.as_str()), Some("#ff00aa"));
        assert!(map.get("nope").is_none());
        assert!(map.get("accent").is_none());
        assert!(map.get("secondary").is_none());
    }

    #[test]
    fn non_object_colors_are_rejected() {
        assert!(normalize_skin_colors(&serde_json::json!("#ff0000")).is_none());
        assert!(normalize_skin_colors(&serde_json::json!([])).is_none());
    }
}
