mod library;
mod update;

use std::sync::Mutex;

use kaizu_core::db::Connection;
use kaizu_core::profile::{self, Hardware, Profile};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

struct AppState {
    db: Mutex<Connection>,
    profile: Profile,
    hardware: Hardware,
    update: update::UpdateRuntime,
}

/// Lo que la interfaz necesita saber al arrancar.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    version: &'static str,
    schema_version: i64,
    document_count: i64,
    ram_bytes: u64,
    profile: Profile,
}

#[tauri::command]
fn app_info(state: State<'_, AppState>) -> Result<AppInfo, String> {
    let db = state
        .db
        .lock()
        .map_err(|_| "la base de datos quedó bloqueada".to_string())?;
    let schema_version = kaizu_core::db::current_version(&db).map_err(|e| e.to_string())?;
    let document_count = db
        .query_row("SELECT COUNT(*) FROM documents", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    Ok(AppInfo {
        version: env!("CARGO_PKG_VERSION"),
        schema_version,
        document_count,
        ram_bytes: state.hardware.ram_bytes,
        profile: state.profile,
    })
}

fn detect_hardware() -> Hardware {
    // La memoria de la tarjeta gráfica se mide en la fase del motor de IA.
    let ram_bytes = match sysinfo::System::new() {
        Ok(mut sys) => {
            sys.refresh_memory();
            sys.total_memory()
        }
        Err(err) => {
            log::warn!("no pude leer la memoria del equipo: {err}");
            0
        }
    };
    Hardware {
        ram_bytes,
        vram_bytes: None,
    }
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn run() {
    tauri::Builder::default()
        // Una sola instancia: abrir Kaizu otra vez solo muestra la ventana.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .build(),
        )
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            let db = kaizu_core::db::open(&data_dir.join("kaizu.db"))?;
            let hardware = detect_hardware();
            let profile = profile::classify(hardware);
            log::info!("perfil del equipo: {profile:?}");
            app.manage(AppState {
                db: Mutex::new(db),
                profile,
                hardware,
                update: update::UpdateRuntime::default(),
            });
            library::clean_staging(app.handle());
            show_main_window(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            update::update_check,
            update::update_start,
            update::update_status,
            update::update_set_folder,
            library::import_prepare,
            library::import_staged_bytes,
            library::import_finish_pdf,
            library::import_cancel,
            library::library_list,
            library::library_delete,
            library::library_rename,
            library::document_bytes,
            library::document_blocks,
            library::document_sections,
            library::search_documents,
        ])
        .run(tauri::generate_context!())
        .expect("no se pudo iniciar Kaizu");
}
