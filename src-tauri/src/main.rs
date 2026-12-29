#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn desktop_context() -> tauri::Context<tauri::Wry> {
    tauri::generate_context!()
}

fn main() {
    tauri::Builder::default()
        .run(desktop_context())
        .expect("failed to start the desktop app");
}

#[test]
fn desktop_context_contains_the_local_frontend() {
    let context = desktop_context();
    assert_eq!(
        context.package_info().version.to_string(),
        env!("CARGO_PKG_VERSION")
    );
    for path in [
        "index.html",
        "assets/app.css",
        "assets/js/app.js",
        "assets/js/identity.js",
        "vendor/app-icon.svg",
        "vendor/i18next/index.js",
        "vendor/oli-designsystem/index.js",
        "vendor/oli-designsystem/styles.css",
        "vendor/oli-designsystem/theme-init.js",
    ] {
        assert!(
            context
                .assets()
                .get(&path.into())
                .is_some_and(|asset| !asset.is_empty()),
            "missing desktop asset: {path}"
        );
    }
}
