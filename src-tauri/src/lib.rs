use serde::Serialize;
#[cfg(any(target_os = "windows", unix))]
use std::process::Command;
use tauri::{AppHandle, Emitter, WebviewWindow};

#[cfg(desktop)]
use tauri_plugin_updater::UpdaterExt;

const REPO_SLUG: &str = "huangqianyi0615/landedsku";
const RELEASES_URL: &str = "https://github.com/huangqianyi0615/landedsku/releases";
const PAGES_URL: &str = "https://huangqianyi0615.github.io/landedsku/";
const ALLOWED_EXTERNAL_PREFIXES: [&str; 2] = [
    "https://github.com/huangqianyi0615/landedsku",
    "https://huangqianyi0615.github.io/landedsku",
];

#[derive(Serialize)]
struct DesktopMeta {
    version: String,
    repo_slug: &'static str,
    releases_url: &'static str,
    pages_url: &'static str,
}

#[derive(Serialize)]
struct UpdateCheckInfo {
    available: bool,
    current_version: String,
    version: Option<String>,
    body: Option<String>,
    date: Option<String>,
}

#[derive(Clone, Serialize)]
struct UpdateProgress {
    downloaded: u64,
    total: Option<u64>,
    finished: bool,
}

fn is_allowed_external_url(url: &str) -> bool {
    let prefix_ok = ALLOWED_EXTERNAL_PREFIXES.iter().any(|&prefix| {
        url == prefix
            || url
                .strip_prefix(prefix)
                .map_or(false, |rest| rest.starts_with('/'))
    });
    if !prefix_ok {
        return false;
    }
    !url.chars().any(|ch| {
        ch.is_control()
            || ch.is_whitespace()
            || matches!(
                ch,
                '"' | '\'' | '&' | '|' | ';' | '^' | '%' | '<' | '>' | '`' | '\\'
            )
    })
}

#[tauri::command]
fn get_app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
fn get_desktop_meta(app: AppHandle) -> DesktopMeta {
    DesktopMeta {
        version: app.package_info().version.to_string(),
        repo_slug: REPO_SLUG,
        releases_url: RELEASES_URL,
        pages_url: PAGES_URL,
    }
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !is_allowed_external_url(&url) {
        return Err("External URL is not allowed".into());
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        Command::new("cmd")
            .args(["/C", "start", "", url.as_str()])
            .creation_flags(0x08000000)
            .spawn()
            .map_err(|e| format!("failed to open external url: {e}"))?;
        Ok(())
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(url.as_str())
            .spawn()
            .map_err(|e| format!("failed to open external url: {e}"))?;
        Ok(())
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg(url.as_str())
            .spawn()
            .map_err(|e| format!("failed to open external url: {e}"))?;
        Ok(())
    }
    #[cfg(not(any(target_os = "windows", unix)))]
    {
        let _ = url;
        Err("Opening external URLs is not supported on this platform".into())
    }
}

#[tauri::command]
fn window_minimize(window: WebviewWindow) -> Result<(), String> {
    window.minimize().map_err(|e| e.to_string())
}

#[tauri::command]
fn window_toggle_maximize(window: WebviewWindow) -> Result<bool, String> {
    let is_max = window.is_maximized().map_err(|e| e.to_string())?;
    if is_max {
        window.unmaximize().map_err(|e| e.to_string())?;
        Ok(false)
    } else {
        window.maximize().map_err(|e| e.to_string())?;
        Ok(true)
    }
}

#[tauri::command]
fn window_close(window: WebviewWindow) -> Result<(), String> {
    window.close().map_err(|e| e.to_string())
}

#[tauri::command]
async fn check_app_update(app: AppHandle) -> Result<UpdateCheckInfo, String> {
    let current_version = app.package_info().version.to_string();
    #[cfg(desktop)]
    {
        let updater = app
            .updater()
            .map_err(|e| format!("updater init failed: {e}"))?;
        match updater
            .check()
            .await
            .map_err(|e| format!("update check failed: {e}"))?
        {
            Some(update) => Ok(UpdateCheckInfo {
                available: true,
                current_version,
                version: Some(update.version),
                body: update.body,
                date: update.date.map(|d| d.to_string()),
            }),
            None => Ok(UpdateCheckInfo {
                available: false,
                current_version,
                version: None,
                body: None,
                date: None,
            }),
        }
    }
    #[cfg(not(desktop))]
    {
        Ok(UpdateCheckInfo {
            available: false,
            current_version,
            version: None,
            body: None,
            date: None,
        })
    }
}

#[tauri::command]
async fn install_app_update(app: AppHandle) -> Result<(), String> {
    #[cfg(desktop)]
    {
        let updater = app
            .updater()
            .map_err(|e| format!("updater init failed: {e}"))?;
        let Some(update) = updater
            .check()
            .await
            .map_err(|e| format!("update check failed: {e}"))?
        else {
            return Err("Already up to date".into());
        };
        let mut downloaded: u64 = 0;
        let emit_handle = app.clone();
        let done_handle = app.clone();
        update
            .download_and_install(
                move |chunk_length, content_length| {
                    downloaded = downloaded.saturating_add(chunk_length as u64);
                    let _ = emit_handle.emit(
                        "updater://progress",
                        UpdateProgress {
                            downloaded,
                            total: content_length,
                            finished: false,
                        },
                    );
                },
                move || {
                    let _ = done_handle.emit(
                        "updater://progress",
                        UpdateProgress {
                            downloaded: 0,
                            total: None,
                            finished: true,
                        },
                    );
                },
            )
            .await
            .map_err(|e| format!("update install failed: {e}"))?;
        app.restart();
    }
    #[cfg(not(desktop))]
    {
        let _ = app;
        Err("Updater is only available on desktop".into())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());

    builder
        .invoke_handler(tauri::generate_handler![
            get_app_version,
            get_desktop_meta,
            open_external_url,
            window_minimize,
            window_toggle_maximize,
            window_close,
            check_app_update,
            install_app_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running LandedSKU desktop application");
}
