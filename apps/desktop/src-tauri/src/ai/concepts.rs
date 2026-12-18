//! Propuesta de conceptos en segundo plano (fase 3): un documento a la vez,
//! parte por parte, guardando el avance para seguir si se cierra Kaizu.

use std::sync::atomic::Ordering;

use kaizu_core::concepts::{self, ConceptView, Job, PartSummary, ProposalView};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use super::{engine, CmdResult, CANCELLED};
use crate::AppState;

/// Tokens de salida por parte: resumen y hasta seis conceptos.
const MAX_TOKENS: u32 = 1_400;

fn lock_err<T>(_: T) -> String {
    "la base quedó bloqueada".into()
}

/// Empieza a trabajar la cola si hay algo y nadie lo está haciendo.
pub fn kick(app: &AppHandle) {
    let state = app.state::<AppState>();
    if !state.ai.installed() || state.ai.proposing.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let state = app.state::<AppState>();
        loop {
            let job = state
                .db
                .lock()
                .ok()
                .and_then(|db| concepts::next_job(&db).ok().flatten());
            let Some(job) = job else { break };
            if let Err(e) = run_job(&app, &job) {
                log::warn!(
                    "no pude proponer conceptos del documento {}: {e}",
                    job.document_id
                );
                if let Ok(db) = state.db.lock() {
                    let _ = concepts::mark_job(
                        &db,
                        job.document_id,
                        "failed",
                        job.next_part,
                        job.total_parts,
                        Some(&e),
                    );
                }
                let _ = app.emit("concepts-changed", job.document_id);
            }
        }
        state.ai.proposing.store(false, Ordering::SeqCst);
    });
}

fn run_job(app: &AppHandle, job: &Job) -> Result<(), String> {
    let state = app.state::<AppState>();
    let ai = &state.ai;
    let doc = job.document_id;
    let (title, parts) = {
        let db = state.db.lock().map_err(lock_err)?;
        let title: String = db
            .query_row("SELECT title FROM documents WHERE id = ?1", [doc], |r| {
                r.get(0)
            })
            .map_err(|_| "ese documento ya no existe".to_string())?;
        let parts = concepts::parts(&db, doc, concepts::budget_chars(ai.plan.context))
            .map_err(|e| e.to_string())?;
        (title, parts)
    };
    let total = parts.len() as i64;
    let cap = concepts::cap_per_part(parts.len());
    let start = job.next_part.clamp(0, total);
    {
        let db = state.db.lock().map_err(lock_err)?;
        concepts::mark_job(&db, doc, "running", start, total, None).map_err(|e| e.to_string())?;
    }
    let _ = app.emit("concepts-changed", doc);
    let system = concepts::system_prompt(cap);
    let mut skipped = 0;
    for part in &parts[start as usize..] {
        if ai.take_pause(doc) {
            let db = state.db.lock().map_err(lock_err)?;
            concepts::mark_job(
                &db,
                doc,
                "failed",
                part.index as i64,
                total,
                Some(CANCELLED),
            )
            .map_err(|e| e.to_string())?;
            let _ = app.emit("concepts-changed", doc);
            return Ok(());
        }
        let user = concepts::user_prompt(&title, part);
        let schema = concepts::schema(part, cap);
        let mut out = None;
        // Si la salida no sirve, se intenta una vez más (decisión 027).
        for _ in 0..2 {
            let raw = ai.with_engines(|e| {
                engine::chat_json(&e.chat, &system, &user, &schema, MAX_TOKENS)
            })?;
            match concepts::validate(&raw, part, cap) {
                Ok(o) => {
                    out = Some(o);
                    break;
                }
                Err(e) => log::warn!("parte {} de {doc}: {e}", part.index),
            }
        }
        let mut db = state.db.lock().map_err(lock_err)?;
        match out {
            Some(o) => {
                concepts::save_part(&mut db, doc, part, &o).map_err(|e| e.to_string())?;
            }
            None => skipped += 1,
        }
        concepts::mark_job(&db, doc, "running", part.index as i64 + 1, total, None)
            .map_err(|e| e.to_string())?;
        drop(db);
        let _ = app.emit("concepts-changed", doc);
    }
    let note = (skipped > 0).then(|| {
        if skipped == 1 {
            "1 parte no se pudo leer".to_string()
        } else {
            format!("{skipped} partes no se pudieron leer")
        }
    });
    let db = state.db.lock().map_err(lock_err)?;
    concepts::mark_job(&db, doc, "done", total, total, note.as_deref())
        .map_err(|e| e.to_string())?;
    drop(db);
    let _ = app.emit("concepts-changed", doc);
    Ok(())
}

/// Al abrir Kaizu, sigue con lo que quedó en la cola.
pub fn resume(app: &AppHandle) {
    let state = app.state::<AppState>();
    let pending = state
        .db
        .lock()
        .ok()
        .and_then(|db| concepts::next_job(&db).ok().flatten())
        .is_some();
    if pending {
        kick(app);
    }
}

// ------------------------------------------------------------------ comandos

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConceptsState {
    jobs: Vec<Job>,
    working: bool,
    proposals: Vec<ProposalView>,
    concepts: Vec<ConceptView>,
}

#[tauri::command]
pub fn concepts_state(state: State<'_, AppState>) -> CmdResult<ConceptsState> {
    let db = state.db.lock().map_err(lock_err)?;
    Ok(ConceptsState {
        jobs: concepts::jobs(&db).map_err(|e| e.to_string())?,
        working: state.ai.proposing.load(Ordering::SeqCst),
        proposals: concepts::pending(&db, None).map_err(|e| e.to_string())?,
        concepts: concepts::list(&db).map_err(|e| e.to_string())?,
    })
}

#[tauri::command]
pub fn concepts_propose(
    app: AppHandle,
    state: State<'_, AppState>,
    document_id: i64,
) -> CmdResult<()> {
    if !state.ai.installed() {
        return Err("Primero activa la IA local en la pestaña Preguntar.".into());
    }
    state.ai.clear_pause(document_id);
    {
        let db = state.db.lock().map_err(lock_err)?;
        concepts::enqueue(&db, document_id).map_err(|e| e.to_string())?;
    }
    let _ = app.emit("concepts-changed", document_id);
    kick(&app);
    Ok(())
}

#[tauri::command]
pub fn concepts_pause(
    app: AppHandle,
    state: State<'_, AppState>,
    document_id: i64,
) -> CmdResult<()> {
    state.ai.request_pause(document_id);
    // Si todavía no empezó, se saca de la cola de una vez.
    let db = state.db.lock().map_err(lock_err)?;
    if let Some(j) = concepts::jobs(&db)
        .map_err(|e| e.to_string())?
        .into_iter()
        .find(|j| j.document_id == document_id && j.status == "queued")
    {
        concepts::mark_job(
            &db,
            document_id,
            "failed",
            j.next_part,
            j.total_parts,
            Some(CANCELLED),
        )
        .map_err(|e| e.to_string())?;
        state.ai.clear_pause(document_id);
    }
    drop(db);
    let _ = app.emit("concepts-changed", document_id);
    Ok(())
}

#[tauri::command]
pub fn proposal_approve(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
    name: String,
    summary: String,
) -> CmdResult<i64> {
    let mut db = state.db.lock().map_err(lock_err)?;
    let out = concepts::approve(&mut db, id, &name, &summary).map_err(|e| e.to_string())?;
    drop(db);
    let _ = app.emit("concepts-changed", ());
    Ok(out)
}

#[tauri::command]
pub fn proposal_reject(app: AppHandle, state: State<'_, AppState>, id: i64) -> CmdResult<()> {
    let db = state.db.lock().map_err(lock_err)?;
    concepts::reject(&db, id).map_err(|e| e.to_string())?;
    drop(db);
    let _ = app.emit("concepts-changed", ());
    Ok(())
}

#[tauri::command]
pub fn concept_update(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
    name: String,
    summary: String,
) -> CmdResult<()> {
    let db = state.db.lock().map_err(lock_err)?;
    concepts::update(&db, id, &name, &summary).map_err(|e| e.to_string())?;
    drop(db);
    let _ = app.emit("concepts-changed", ());
    Ok(())
}

#[tauri::command]
pub fn concept_delete(app: AppHandle, state: State<'_, AppState>, id: i64) -> CmdResult<()> {
    let db = state.db.lock().map_err(lock_err)?;
    concepts::delete(&db, id).map_err(|e| e.to_string())?;
    drop(db);
    let _ = app.emit("concepts-changed", ());
    Ok(())
}

#[tauri::command]
pub fn part_summaries(state: State<'_, AppState>, document_id: i64) -> CmdResult<Vec<PartSummary>> {
    let db = state.db.lock().map_err(lock_err)?;
    concepts::summaries(&db, document_id).map_err(|e| e.to_string())
}
