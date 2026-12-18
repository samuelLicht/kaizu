//! Propuestas en segundo plano: conceptos (fase 3) y tarjetas (fase 4).
//! Un documento a la vez, parte por parte, guardando el avance para seguir
//! si se cierra Kaizu.

use std::sync::atomic::Ordering;

use kaizu_core::cards::{self, CardProposalView, CardView, Schedule};
use kaizu_core::concepts::{self, ConceptView, Job, PartSummary, ProposalView};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use super::{engine, CmdResult, CANCELLED};
use crate::AppState;

/// Tokens de salida por parte: resumen y hasta seis conceptos.
const MAX_TOKENS: u32 = 1_400;
/// Tokens de salida por tanda de tarjetas: hasta doce preguntas cortas.
const CARD_TOKENS: u32 = 1_600;

#[derive(Clone, Copy)]
enum Kind {
    Concepts,
    Cards,
}

fn mark(
    db: &kaizu_core::db::Connection,
    kind: Kind,
    doc: i64,
    status: &str,
    next: i64,
    total: i64,
    error: Option<&str>,
) -> Result<(), String> {
    match kind {
        Kind::Concepts => concepts::mark_job(db, doc, status, next, total, error),
        Kind::Cards => cards::mark_job(db, doc, status, next, total, error),
    }
    .map_err(|e| e.to_string())
}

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
            // Primero los conceptos: las tarjetas salen de ellos.
            let next = state.db.lock().ok().and_then(|db| {
                if let Some(j) = concepts::next_job(&db).ok().flatten() {
                    return Some((Kind::Concepts, j));
                }
                cards::next_job(&db)
                    .ok()
                    .flatten()
                    .map(|j| (Kind::Cards, j))
            });
            let Some((kind, job)) = next else { break };
            let result = match kind {
                Kind::Concepts => run_job(&app, &job),
                Kind::Cards => run_card_job(&app, &job),
            };
            if let Err(e) = result {
                log::warn!(
                    "no pude terminar la propuesta del documento {}: {e}",
                    job.document_id
                );
                if let Ok(db) = state.db.lock() {
                    let _ = mark(
                        &db,
                        kind,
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

fn run_card_job(app: &AppHandle, job: &Job) -> Result<(), String> {
    let state = app.state::<AppState>();
    let ai = &state.ai;
    let doc = job.document_id;
    let (title, batches) = {
        let db = state.db.lock().map_err(lock_err)?;
        let title: String = db
            .query_row("SELECT title FROM documents WHERE id = ?1", [doc], |r| {
                r.get(0)
            })
            .map_err(|_| "ese documento ya no existe".to_string())?;
        let batches = cards::batches(&db, doc, concepts::budget_chars(ai.plan.context))
            .map_err(|e| e.to_string())?;
        (title, batches)
    };
    // Si se pausó a medias, lo que ya tiene propuestas no vuelve a la lista:
    // el avance se cuenta sobre lo que falta.
    let done = job.next_part.max(0);
    let total = done + batches.len() as i64;
    {
        let db = state.db.lock().map_err(lock_err)?;
        mark(&db, Kind::Cards, doc, "running", done, total, None)?;
    }
    let _ = app.emit("concepts-changed", doc);
    let system = cards::system_prompt();
    let mut skipped = 0;
    for (i, batch) in batches.iter().enumerate() {
        let at = done + i as i64;
        if ai.take_pause(doc) {
            let db = state.db.lock().map_err(lock_err)?;
            mark(&db, Kind::Cards, doc, "failed", at, total, Some(CANCELLED))?;
            let _ = app.emit("concepts-changed", doc);
            return Ok(());
        }
        let user = cards::user_prompt(&title, batch);
        let schema = cards::schema(batch);
        let mut out = None;
        for _ in 0..2 {
            let raw = ai.with_engines(|e| {
                engine::chat_json(&e.chat, &system, &user, &schema, CARD_TOKENS)
            })?;
            match cards::validate(&raw, batch) {
                Ok(o) if !o.is_empty() => {
                    out = Some(o);
                    break;
                }
                Ok(_) => log::warn!("tanda {at} de {doc}: sin tarjetas válidas"),
                Err(e) => log::warn!("tanda {at} de {doc}: {e}"),
            }
        }
        let mut db = state.db.lock().map_err(lock_err)?;
        match out {
            Some(o) => {
                cards::save_batch(&mut db, doc, &o).map_err(|e| e.to_string())?;
            }
            None => skipped += 1,
        }
        mark(&db, Kind::Cards, doc, "running", at + 1, total, None)?;
        drop(db);
        let _ = app.emit("concepts-changed", doc);
    }
    let note = (skipped > 0).then(|| {
        if skipped == 1 {
            "1 tanda no dio tarjetas".to_string()
        } else {
            format!("{skipped} tandas no dieron tarjetas")
        }
    });
    let db = state.db.lock().map_err(lock_err)?;
    mark(&db, Kind::Cards, doc, "done", total, total, note.as_deref())?;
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
        .map(|db| {
            concepts::next_job(&db).ok().flatten().is_some()
                || cards::next_job(&db).ok().flatten().is_some()
        })
        .unwrap_or(false);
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
    card_jobs: Vec<Job>,
    card_proposals: Vec<CardProposalView>,
    cards: Vec<CardView>,
}

#[tauri::command]
pub fn concepts_state(state: State<'_, AppState>) -> CmdResult<ConceptsState> {
    let db = state.db.lock().map_err(lock_err)?;
    Ok(ConceptsState {
        jobs: concepts::jobs(&db).map_err(|e| e.to_string())?,
        working: state.ai.proposing.load(Ordering::SeqCst),
        proposals: concepts::pending(&db, None).map_err(|e| e.to_string())?,
        concepts: concepts::list(&db).map_err(|e| e.to_string())?,
        card_jobs: cards::jobs(&db).map_err(|e| e.to_string())?,
        card_proposals: cards::pending(&db).map_err(|e| e.to_string())?,
        cards: cards::list(&db).map_err(|e| e.to_string())?,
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
    if let Some(j) = cards::jobs(&db)
        .map_err(|e| e.to_string())?
        .into_iter()
        .find(|j| j.document_id == document_id && j.status == "queued")
    {
        cards::mark_job(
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

// ------------------------------------------------------------------ tarjetas

#[tauri::command]
pub fn cards_propose(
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
        let resume = cards::jobs(&db)
            .map_err(|e| e.to_string())?
            .into_iter()
            .find(|j| j.document_id == document_id);
        match resume {
            // Pausado o fallado: sigue contando desde donde iba.
            Some(j) if j.status == "failed" => {
                cards::mark_job(&db, document_id, "queued", j.next_part, j.total_parts, None)
            }
            _ => cards::enqueue(&db, document_id),
        }
        .map_err(|e| e.to_string())?;
    }
    let _ = app.emit("concepts-changed", document_id);
    kick(&app);
    Ok(())
}

#[tauri::command]
pub fn card_proposal_approve(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
    front: String,
    back: String,
    now: String,
) -> CmdResult<i64> {
    let mut db = state.db.lock().map_err(lock_err)?;
    let out = cards::approve(&mut db, id, &front, &back, &now).map_err(|e| e.to_string())?;
    drop(db);
    let _ = app.emit("concepts-changed", ());
    Ok(out)
}

#[tauri::command]
pub fn card_proposal_reject(app: AppHandle, state: State<'_, AppState>, id: i64) -> CmdResult<()> {
    let db = state.db.lock().map_err(lock_err)?;
    cards::reject(&db, id).map_err(|e| e.to_string())?;
    drop(db);
    let _ = app.emit("concepts-changed", ());
    Ok(())
}

#[tauri::command]
pub fn card_create(
    app: AppHandle,
    state: State<'_, AppState>,
    concept_id: i64,
    front: String,
    back: String,
    now: String,
) -> CmdResult<i64> {
    let db = state.db.lock().map_err(lock_err)?;
    let out = cards::create(&db, concept_id, &front, &back, &now).map_err(|e| e.to_string())?;
    drop(db);
    let _ = app.emit("concepts-changed", ());
    Ok(out)
}

#[tauri::command]
pub fn card_update(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
    front: String,
    back: String,
) -> CmdResult<()> {
    let db = state.db.lock().map_err(lock_err)?;
    cards::update(&db, id, &front, &back).map_err(|e| e.to_string())?;
    drop(db);
    let _ = app.emit("concepts-changed", ());
    Ok(())
}

#[tauri::command]
pub fn card_delete(app: AppHandle, state: State<'_, AppState>, id: i64) -> CmdResult<()> {
    let db = state.db.lock().map_err(lock_err)?;
    cards::delete(&db, id).map_err(|e| e.to_string())?;
    drop(db);
    let _ = app.emit("concepts-changed", ());
    Ok(())
}

/// Guarda un repaso. No avisa a la interfaz: ella ya tiene el estado nuevo
/// y así la sesión de repaso no se vuelve a dibujar con cada tarjeta.
#[tauri::command]
pub fn card_review(
    state: State<'_, AppState>,
    id: i64,
    rating: i64,
    next: Schedule,
    reviewed_at: String,
) -> CmdResult<()> {
    let mut db = state.db.lock().map_err(lock_err)?;
    cards::record_review(&mut db, id, rating, &next, &reviewed_at).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn reviews_since(state: State<'_, AppState>, since: String) -> CmdResult<i64> {
    let db = state.db.lock().map_err(lock_err)?;
    cards::reviews_since(&db, &since).map_err(|e| e.to_string())
}
