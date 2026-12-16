use tauri::Manager;

pub const SELECT_ALL_MENU_ID: &str = "rav-select-all";

pub fn initialization_script() -> &'static str {
    include_str!("../../../../src/app/platform/native-select-all.js")
}

/// Each WebView checks its own DOM focus. The fixed public-DOM command never
/// reads application text, accepts script input, or changes an unfocused view.
pub fn select_all<R: tauri::Runtime>(app: &tauri::AppHandle<R>) {
    const COMMAND: &str = "window.__ravNativeSelectAll?.();";
    for view in app.webviews().into_values() {
        if let Err(error) = view.eval(COMMAND) {
            eprintln!("[rav-app] failed to deliver Select All: {error}");
        }
    }
}
