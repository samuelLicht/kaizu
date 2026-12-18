mod ai;
mod library;
mod update;

use std::sync::Mutex;

use kaizu_core::db::Connection;
use kaizu_core::profile::{self, Hardware, Profile};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

struct AppState {
    db: Mutex<Connection>,
    ai: ai::AiRuntime,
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
            let ai = ai::AiRuntime::new(data_dir.join("ia"));
            let hardware = ai.hardware();
            let profile = profile::classify(hardware);
            log::info!("perfil del equipo: {profile:?}");
            app.manage(AppState {
                db: Mutex::new(db),
                ai,
                profile,
                hardware,
                update: update::UpdateRuntime::default(),
            });
            library::clean_staging(app.handle());
            ai::start_idle_watch(app.handle().clone());
            ai::resume_indexing(app.handle());
            ai::concepts::resume(app.handle());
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
            ai::ai_status,
            ai::ai_install,
            ai::ai_cancel,
            ai::ai_ask,
            ai::concepts::concepts_state,
            ai::concepts::concepts_propose,
            ai::concepts::concepts_pause,
            ai::concepts::proposal_approve,
            ai::concepts::proposal_reject,
            ai::concepts::concept_update,
            ai::concepts::concept_delete,
            ai::concepts::part_summaries,
            ai::concepts::cards_propose,
            ai::concepts::card_proposal_approve,
            ai::concepts::card_proposal_reject,
            ai::concepts::card_create,
            ai::concepts::card_update,
            ai::concepts::card_delete,
            ai::concepts::card_review,
            ai::concepts::reviews_since,
        ])
        .build(tauri::generate_context!())
        .expect("no se pudo iniciar Kaizu")
        .run(|app, event| {
            // Al cerrar, el motor de IA se apaga con Kaizu.
            if let tauri::RunEvent::Exit = event {
                app.state::<AppState>().ai.shutdown();
            }
        });
}
