use tauri::menu::{Menu, MenuItemBuilder, HELP_SUBMENU_ID};
#[cfg(target_os = "macos")]
use tauri::menu::{PredefinedMenuItem, Submenu, WINDOW_SUBMENU_ID};

use crate::app::constants::{ABOUT_MENU_ID, ONLINE_DOCS_MENU_ID, RAV_DOCS_URL};
use tauri::{Emitter, Manager};

pub fn handle_menu_event<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    event: tauri::menu::MenuEvent,
) {
    match event.id().as_ref() {
        #[cfg(target_os = "macos")]
        super::native_edit::SELECT_ALL_MENU_ID => super::native_edit::select_all(app),
        ONLINE_DOCS_MENU_ID => {
            let _ = super::controls::open_external_url(RAV_DOCS_URL.to_string());
        }
        ABOUT_MENU_ID => {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.emit("show-about", ());
            }
        }
        _ => {}
    }
}

/// Construct RAV's native application menu without coupling menu details to
/// the application bootstrap lifecycle.
pub fn build_desktop_menu<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> tauri::Result<Menu<R>> {
    #[cfg(target_os = "macos")]
    {
        let pkg_info = app.package_info();
        let about_item =
            MenuItemBuilder::with_id(ABOUT_MENU_ID, "About Rive Animation Viewer").build(app)?;
        let docs_item =
            MenuItemBuilder::with_id(ONLINE_DOCS_MENU_ID, "RAV Documentation").build(app)?;

        let app_menu = Submenu::with_items(
            app,
            pkg_info.name.clone(),
            true,
            &[
                &about_item,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::services(app, None)?,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::hide(app, None)?,
                &PredefinedMenuItem::hide_others(app, None)?,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::quit(app, None)?,
            ],
        )?;

        let file_menu = Submenu::with_items(
            app,
            "File",
            true,
            &[&PredefinedMenuItem::close_window(app, None)?],
        )?;

        let edit_menu = Submenu::with_items(
            app,
            "Edit",
            true,
            &[
                &PredefinedMenuItem::undo(app, None)?,
                &PredefinedMenuItem::redo(app, None)?,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::cut(app, None)?,
                &PredefinedMenuItem::copy(app, None)?,
                &PredefinedMenuItem::paste(app, None)?,
                &MenuItemBuilder::with_id(super::native_edit::SELECT_ALL_MENU_ID, "Select All")
                    .build(app)?,
            ],
        )?;

        let view_menu = Submenu::with_items(
            app,
            "View",
            true,
            &[&PredefinedMenuItem::fullscreen(app, None)?],
        )?;

        let window_menu = Submenu::with_id_and_items(
            app,
            WINDOW_SUBMENU_ID,
            "Window",
            true,
            &[
                &PredefinedMenuItem::minimize(app, None)?,
                &PredefinedMenuItem::maximize(app, None)?,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::close_window(app, None)?,
            ],
        )?;

        let help_menu =
            Submenu::with_id_and_items(app, HELP_SUBMENU_ID, "Help", true, &[&docs_item])?;

        Menu::with_items(
            app,
            &[
                &app_menu,
                &file_menu,
                &edit_menu,
                &view_menu,
                &window_menu,
                &help_menu,
            ],
        )
    }

    #[cfg(not(target_os = "macos"))]
    {
        let menu = Menu::default(app)?;
        let docs_item =
            MenuItemBuilder::with_id(ONLINE_DOCS_MENU_ID, "RAV Documentation").build(app)?;
        if let Some(tauri::menu::MenuItemKind::Submenu(help_menu)) = menu.get(HELP_SUBMENU_ID) {
            help_menu.append(&docs_item)?;
        }
        Ok(menu)
    }
}
