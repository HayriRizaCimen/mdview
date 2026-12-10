//! Native menu. Set only on macOS, where an app without its own menu gets
//! Tauri's default one, whose Cmd+W closes the whole window instead of a tab.
//! On Windows/Linux shortcuts are handled in the webview and no menu bar is shown.
//!
//! Every custom item's id is sent to the frontend as a `menu` event.

use tauri::{
    menu::{Menu, MenuBuilder, MenuItemBuilder, SubmenuBuilder},
    AppHandle, Runtime,
};

/// (id, label, accelerator) of the custom items, grouped by submenu.
pub const FILE_ITEMS: &[(&str, &str, &str)] = &[
    ("open", "Aç…", "CmdOrCtrl+O"),
    ("open-folder", "Klasör aç…", "CmdOrCtrl+Shift+O"),
    ("export-html", "HTML olarak dışa aktar…", "CmdOrCtrl+Shift+E"),
    ("print", "Yazdır / PDF…", "CmdOrCtrl+P"),
    ("close-tab", "Sekmeyi kapat", "CmdOrCtrl+W"),
];
pub const VIEW_ITEMS: &[(&str, &str, &str)] = &[
    ("find", "Bul…", "CmdOrCtrl+F"),
    ("reload", "Yeniden yükle", "CmdOrCtrl+R"),
    ("toggle-sidebar", "Kenar çubuğu", "CmdOrCtrl+B"),
    ("toggle-theme", "Açık / koyu tema", "CmdOrCtrl+Shift+L"),
    ("next-tab", "Sonraki sekme", "Ctrl+Tab"),
    ("prev-tab", "Önceki sekme", "Ctrl+Shift+Tab"),
];

pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let item = |(id, label, accel): &(&str, &str, &str)| {
        MenuItemBuilder::with_id(*id, *label).accelerator(*accel).build(app)
    };

    let app_menu = SubmenuBuilder::new(app, "mdview")
        .about(None)
        .separator()
        .services()
        .separator()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        .quit()
        .build()?;

    let mut file = SubmenuBuilder::new(app, "Dosya");
    for spec in FILE_ITEMS {
        file = file.item(&item(spec)?);
    }

    let edit = SubmenuBuilder::new(app, "Düzen").copy().select_all().build()?;

    let mut view = SubmenuBuilder::new(app, "Görünüm");
    for spec in VIEW_ITEMS {
        view = view.item(&item(spec)?);
    }
    let view = view.separator().fullscreen().build()?;

    let window = SubmenuBuilder::new(app, "Pencere").minimize().maximize().separator().close_window().build()?;

    MenuBuilder::new(app)
        .items(&[&app_menu, &file.build()?, &edit, &view, &window])
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri::menu::MenuItemKind;

    fn ids<R: Runtime>(items: Vec<MenuItemKind<R>>, out: &mut Vec<String>) {
        for i in items {
            match i {
                MenuItemKind::Submenu(s) => ids(s.items().unwrap(), out),
                MenuItemKind::MenuItem(m) => out.push(m.id().0.clone()),
                _ => {}
            }
        }
    }

    #[test]
    fn menu_has_all_custom_actions_and_no_duplicate_accelerators() {
        let app = tauri::test::mock_app();
        let menu = build(app.handle()).expect("menu builds");
        let mut got = Vec::new();
        ids(menu.items().unwrap(), &mut got);
        let expected: Vec<String> = FILE_ITEMS.iter().chain(VIEW_ITEMS).map(|(id, _, _)| id.to_string()).collect();
        assert_eq!(got, expected);

        let mut accels: Vec<_> = FILE_ITEMS.iter().chain(VIEW_ITEMS).map(|(_, _, a)| *a).collect();
        accels.sort();
        accels.dedup();
        assert_eq!(accels.len(), FILE_ITEMS.len() + VIEW_ITEMS.len());
    }
}
