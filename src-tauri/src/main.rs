// Phantom Node desktop shell.
//
// The game is a static web bundle (`npm run build` → dist/), embedded into the
// executable at compile time and rendered by the system WebView2. There is no
// IPC and no native plugin: everything the game does, it does in the page, so
// the desktop build and the browser build are the same game by construction.

// Release builds are a GUI app: no console window behind the game.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Phantom Node");
}
