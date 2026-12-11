pub mod activator;
pub mod bridge;
pub mod commands;
pub mod models;
pub mod parser;
pub mod providers;
pub mod store;
pub mod watcher;

use crate::models::FontFormat;
use crate::store::AppState;
use crate::watcher::FolderWatcher;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::http::{header, Method, Response, StatusCode};
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, RunEvent, WindowEvent};

pub static ALLOW_EXIT: AtomicBool = AtomicBool::new(false);

pub fn show_main_window(app_handle: &tauri::AppHandle) {
    if let Some(window) = app_handle.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn perform_clean_exit(app_handle: &tauri::AppHandle) {
    ALLOW_EXIT.store(true, Ordering::SeqCst);
    let state = app_handle.state::<AppState>();
    let _ = state.save_config();
    let deactivated = if let Ok(mut guard) = state.inner.write() {
        if guard.settings.deactivate_on_exit {
            guard.activator.deactivate_all();
            true
        } else {
            false
        }
    } else {
        false
    };
    if deactivated {
        let _ = state.sync_ai_bridge();
    }
    app_handle.exit(0);
}

fn build_empty_cors_response(status: StatusCode) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::ACCESS_CONTROL_ALLOW_METHODS, "GET, OPTIONS")
        .header(header::ACCESS_CONTROL_ALLOW_HEADERS, "*")
        .body(Vec::new())
        .expect("valid empty HTTP response")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }));
    }

    let app = builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .register_asynchronous_uri_scheme_protocol("fontrust", |ctx, request, responder| {
            if request.method() == Method::OPTIONS {
                responder.respond(build_empty_cors_response(StatusCode::NO_CONTENT));
                return;
            }

            let uri_path = request.uri().path().to_string();

            if let Some(rest) = uri_path.strip_prefix("/google-preview/") {
                let parts: Vec<&str> = rest.split('/').collect();
                if parts.len() == 4 {
                    let id = parts[0].to_string();
                    let subset = parts[1].to_string();
                    let weight = parts[2].parse::<u16>().unwrap_or(400);
                    let style = parts[3].to_string();
                    let app_handle = ctx.app_handle().clone();
                    let (client, cache_dir) = {
                        let state = app_handle.state::<AppState>();
                        (state.http_client.clone(), state.google_cache_dir.clone())
                    };
                    tauri::async_runtime::spawn(async move {
                        let response = match providers::google::get_or_fetch_preview_woff2(
                            &client, &cache_dir, &id, &subset, weight, &style,
                        )
                        .await
                        {
                            Ok(bytes) => Response::builder()
                                .status(StatusCode::OK)
                                .header(header::CONTENT_TYPE, "font/woff2")
                                .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                                .header(header::CACHE_CONTROL, "public, max-age=31536000, immutable")
                                .body(bytes)
                                .unwrap_or_else(|_| {
                                    build_empty_cors_response(StatusCode::INTERNAL_SERVER_ERROR)
                                }),
                            Err(_) => build_empty_cors_response(StatusCode::NOT_FOUND),
                        };
                        responder.respond(response);
                    });
                    return;
                }
                responder.respond(build_empty_cors_response(StatusCode::NOT_FOUND));
                return;
            }

            let font_id = uri_path.strip_prefix("/font/").map(str::to_string);

            let Some(font_id) = font_id.filter(|id| !id.is_empty()) else {
                responder.respond(build_empty_cors_response(StatusCode::NOT_FOUND));
                return;
            };

            let app_handle = ctx.app_handle().clone();
            let lookup: Option<(PathBuf, FontFormat)> = {
                let state = app_handle.state::<AppState>();
                let Ok(guard) = state.inner.read() else {
                    responder.respond(build_empty_cors_response(StatusCode::INTERNAL_SERVER_ERROR));
                    return;
                };
                guard
                    .fonts
                    .get(&font_id)
                    .map(|f| (PathBuf::from(&f.file_path), f.format))
            };

            let Some((file_path, format)) = lookup else {
                responder.respond(build_empty_cors_response(StatusCode::NOT_FOUND));
                return;
            };

            tauri::async_runtime::spawn_blocking(move || {
                let response = match std::fs::read(&file_path) {
                    Ok(bytes) => Response::builder()
                        .status(StatusCode::OK)
                        .header(header::CONTENT_TYPE, format.mime_type())
                        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                        .header(header::CACHE_CONTROL, "public, max-age=31536000, immutable")
                        .body(bytes)
                        .unwrap_or_else(|_| {
                            build_empty_cors_response(StatusCode::INTERNAL_SERVER_ERROR)
                        }),
                    Err(_) => build_empty_cors_response(StatusCode::NOT_FOUND),
                };
                responder.respond(response);
            });
        })
        .setup(|app| {
            let config_dir = app
                .path()
                .app_config_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("fontrust"));
            let google_cache_dir = app
                .path()
                .app_cache_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("fontrust-cache"))
                .join("google");
            let app_state = AppState::new(config_dir, google_cache_dir);
            let existing_folders = app_state.load_from_disk();

            let shared_inner = Arc::clone(&app_state.inner);
            let handle_for_watcher = app.handle().clone();
            let mut folder_watcher = FolderWatcher::new(350, move |paths| {
                let inner = Arc::clone(&shared_inner);
                let handle = handle_for_watcher.clone();
                tauri::async_runtime::spawn_blocking(move || {
                    let delta_opt = {
                        let Ok(mut guard) = inner.write() else {
                            return;
                        };
                        guard.reconcile_paths(&paths)
                    };
                    if let Some((delta, active_changed)) = delta_opt {
                        if active_changed {
                            let state = handle.state::<AppState>();
                            let _ = state.save_config();
                            let _ = state.sync_ai_bridge();
                        }
                        let _ = handle.emit("library:delta", delta);
                    }
                });
            })?;

            for folder in &existing_folders {
                let _ = folder_watcher.watch(folder);
            }

            if let Ok(mut watcher_guard) = app_state.watcher.lock() {
                *watcher_guard = Some(folder_watcher);
            }

            app.manage(app_state);

            let handle_for_system = app.handle().clone();
            providers::system::start_font_change_listener(move || {
                let _ = handle_for_system.emit("system-fonts:changed", ());
            });

            // Build Windows System Tray icon & context menu for background workflow.
            let open_item = MenuItemBuilder::with_id("open", "Open FontRust").build(app)?;
            let settings_item =
                MenuItemBuilder::with_id("settings", "Settings & Integrations").build(app)?;
            let quit_item = MenuItemBuilder::with_id("quit", "Quit FontRust").build(app)?;

            let tray_menu = MenuBuilder::new(app)
                .items(&[&open_item, &settings_item])
                .separator()
                .items(&[&quit_item])
                .build()?;

            let mut tray_builder = TrayIconBuilder::with_id("main-tray")
                .tooltip("FontRust — Real-time Font Manager")
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app_handle, event| match event.id().as_ref() {
                    "open" => show_main_window(app_handle),
                    "settings" => {
                        show_main_window(app_handle);
                        let _ = app_handle.emit("ui:open-settings", ());
                    }
                    "quit" => perform_clean_exit(app_handle),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::DoubleClick {
                        button: MouseButton::Left,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            tray_builder.build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::CloseRequested { api, .. } => {
                if !ALLOW_EXIT.load(Ordering::SeqCst) {
                    let state = window.app_handle().state::<AppState>();
                    let minimize_to_tray = state
                        .inner
                        .read()
                        .map(|g| g.settings.minimize_to_tray)
                        .unwrap_or(true);
                    if minimize_to_tray {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
            }
            WindowEvent::Resized(_) => {
                let state = window.app_handle().state::<AppState>();
                let hide_on_min = state
                    .inner
                    .read()
                    .map(|g| g.settings.minimize_on_minimize)
                    .unwrap_or(false);
                if hide_on_min && window.is_minimized().unwrap_or(false) {
                    let _ = window.hide();
                }
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_library,
            commands::add_watched_folder,
            commands::remove_watched_folder,
            commands::rescan_folder,
            commands::set_fonts_active,
            commands::set_settings,
            commands::reveal_in_explorer,
            commands::hide_to_tray,
            commands::quit_app,
            commands::google_get_catalog,
            commands::google_set_variants_active,
            commands::google_clear_cache,
            commands::system_get_fonts,
            commands::open_external_url,
            commands::adobe_get_status,
            commands::adobe_connect,
            commands::adobe_disconnect,
            commands::adobe_list_kits,
            commands::adobe_lookup_family,
            commands::adobe_add_family_to_kit,
            commands::adobe_remove_family_from_kit,
            commands::adobe_publish_kit,
            commands::toggle_favorite,
            commands::create_collection,
            commands::rename_collection,
            commands::delete_collection,
            commands::update_collection_item,
            commands::get_ai_bridge_status,
            commands::sync_ai_bridge_now,
            commands::open_ai_bridge_folder,
        ])
        .build(tauri::generate_context!())
        .expect("error while building FontRust");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            let state = app_handle.state::<AppState>();
            let _ = state.save_config();
            let deactivated = if let Ok(mut guard) = state.inner.write() {
                if guard.settings.deactivate_on_exit {
                    guard.activator.deactivate_all();
                    true
                } else {
                    false
                }
            } else {
                false
            };
            if deactivated {
                let _ = state.sync_ai_bridge();
            }
        }
    });
}
