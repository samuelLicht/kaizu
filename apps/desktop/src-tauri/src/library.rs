//! Biblioteca: importar PDF y Word con una copia propia, leerlos y buscar en ellos.
//!
//! Importar un DOCX se hace todo aquí. Un PDF va en dos pasos: Kaizu guarda la
//! copia, la interfaz saca el texto con PDF.js y lo manda de vuelta para guardarlo.

use std::fs;
use std::path::{Path, PathBuf};

use kaizu_core::extract::Extracted;
use kaizu_core::library::{self, DocumentSummary, Kind, NewDocument, StoredBlock, StoredSection};
use kaizu_core::pdf::{OutlineItem, Page};
use kaizu_core::search::{self, Hit};
use serde::Serialize;
use tauri::ipc::Response;
use tauri::{AppHandle, Manager, State};

use crate::AppState;

type CmdResult<T> = Result<T, String>;

/// Un documento más grande que esto no se importa.
const MAX_FILE: u64 = 500 * 1024 * 1024;

/// Carpeta con las copias de los documentos importados.
pub fn library_dir(app: &AppHandle) -> CmdResult<PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("biblioteca");
    Ok(dir)
}

fn staging_dir(app: &AppHandle) -> CmdResult<PathBuf> {
    Ok(library_dir(app)?.join(".importando"))
}

/// Borra lo que quedó a medio importar si Kaizu se cerró en el camino.
pub fn clean_staging(app: &AppHandle) {
    if let Ok(dir) = staging_dir(app) {
        if dir.exists() {
            if let Err(err) = fs::remove_dir_all(&dir) {
                log::warn!("no pude limpiar las importaciones a medias: {err}");
            }
        }
    }
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn with_db<T>(
    state: &State<'_, AppState>,
    f: impl FnOnce(&mut kaizu_core::db::Connection) -> kaizu_core::Result<T>,
) -> CmdResult<T> {
    let mut db = state
        .db
        .lock()
        .map_err(|_| "la base de datos quedó bloqueada".to_string())?;
    f(&mut db).map_err(err)
}

/// La huella de un archivo a medio importar: 64 caracteres hexadecimales.
fn check_token(token: &str) -> CmdResult<()> {
    if token.len() == 64 && token.bytes().all(|b| b.is_ascii_hexdigit()) {
        Ok(())
    } else {
        Err("importación desconocida".into())
    }
}

fn staged_path(app: &AppHandle, token: &str, kind: Kind) -> CmdResult<PathBuf> {
    check_token(token)?;
    Ok(staging_dir(app)?.join(format!("{token}.{}", kind.as_str())))
}

#[derive(Serialize)]
#[serde(
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    tag = "status"
)]
pub enum Prepared {
    /// Ya estaba en la biblioteca.
    Duplicate { document_id: i64, title: String },
    /// Importado del todo (DOCX).
    Done { document_id: i64, title: String },
    /// PDF copiado: falta que la interfaz saque el texto.
    NeedsText { token: String, title: String },
}

fn original_name(path: &Path) -> String {
    path.file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("documento")
        .to_string()
}

fn document_title(state: &State<'_, AppState>, id: i64) -> CmdResult<String> {
    with_db(state, |db| {
        Ok(
            db.query_row("SELECT title FROM documents WHERE id = ?1", [id], |r| {
                r.get(0)
            })?,
        )
    })
}

/// Guarda el documento y deja su copia en la biblioteca. Si ya estaba, lo dice.
fn store(
    app: &AppHandle,
    state: &State<'_, AppState>,
    staged: &Path,
    doc: &NewDocument,
    ex: &Extracted,
) -> CmdResult<Prepared> {
    let dest = library_dir(app)?.join(doc.file_name);
    let inserted = with_db(state, |db| library::insert(db, doc, ex));
    match inserted {
        Ok(id) => {
            fs::rename(staged, &dest)
                .or_else(|_| {
                    fs::copy(staged, &dest)
                        .map(|_| ())
                        .and_then(|_| fs::remove_file(staged))
                })
                .map_err(|e| {
                    // Sin copia no se puede leer: se deshace la importación.
                    let _ = with_db(state, |db| library::delete(db, id));
                    format!("no pude guardar la copia del documento: {e}")
                })?;
            // Con la IA instalada, el documento nuevo se prepara para buscar por significado.
            crate::ai::kick_indexing(app);
            Ok(Prepared::Done {
                document_id: id,
                title: doc.title.to_string(),
            })
        }
        Err(e) => {
            let _ = fs::remove_file(staged);
            match with_db(state, |db| library::find_by_hash(db, doc.hash))? {
                Some(id) => Ok(Prepared::Duplicate {
                    document_id: id,
                    title: document_title(state, id)?,
                }),
                None => Err(e),
            }
        }
    }
}

#[tauri::command]
pub async fn import_prepare(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> CmdResult<Prepared> {
    let source = PathBuf::from(&path);
    let kind = Kind::from_path(&source).ok_or("Kaizu solo importa archivos PDF y DOCX")?;
    let meta = fs::metadata(&source).map_err(|_| "no encontré el archivo".to_string())?;
    if !meta.is_file() {
        return Err("eso no es un archivo".into());
    }
    if meta.len() > MAX_FILE {
        return Err(format!("el archivo pasa de {} MB", MAX_FILE / 1024 / 1024));
    }
    let name = original_name(&source);
    let staging = staging_dir(&app)?;
    fs::create_dir_all(&staging).map_err(err)?;
    fs::create_dir_all(library_dir(&app)?).map_err(err)?;

    // Se copia primero y se mide la huella de la copia: así lo que se guarda es
    // exactamente lo que se revisó, aunque el original cambie mientras tanto.
    let temp = staging.join(format!(
        "{}-{}.tmp",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0)
    ));
    let work = {
        let temp = temp.clone();
        tauri::async_runtime::spawn_blocking(move || -> CmdResult<String> {
            fs::copy(&source, &temp).map_err(|e| format!("no pude copiar el archivo: {e}"))?;
            library::hash_file(&temp).map_err(err)
        })
    };
    let hash = work.await.map_err(err)??;

    if let Some(id) = with_db(&state, |db| library::find_by_hash(db, &hash))? {
        let _ = fs::remove_file(&temp);
        return Ok(Prepared::Duplicate {
            document_id: id,
            title: document_title(&state, id)?,
        });
    }
    let staged = staged_path(&app, &hash, kind)?;
    fs::rename(&temp, &staged).map_err(err)?;

    match kind {
        Kind::Pdf => Ok(Prepared::NeedsText {
            token: hash,
            title: library::title_from_file_name(&name),
        }),
        Kind::Docx => {
            let parse = {
                let staged = staged.clone();
                tauri::async_runtime::spawn_blocking(move || {
                    fs::File::open(&staged)
                        .map_err(kaizu_core::Error::from)
                        .and_then(kaizu_core::docx::extract)
                        .map_err(err)
                })
            };
            let ex = match parse.await.map_err(err)? {
                Ok(ex) => ex,
                Err(e) => {
                    let _ = fs::remove_file(&staged);
                    return Err(e);
                }
            };
            if ex.blocks.is_empty() {
                let _ = fs::remove_file(&staged);
                return Err("el documento de Word no tiene texto".into());
            }
            let title = library::title_from_file_name(&name);
            let file_name = format!("{hash}.docx");
            let doc = NewDocument {
                hash: &hash,
                kind,
                title: &title,
                file_name: &file_name,
                original_name: &name,
                size_bytes: meta.len(),
            };
            store(&app, &state, &staged, &doc, &ex)
        }
    }
}

/// Bytes del PDF a medio importar, para que PDF.js saque el texto.
#[tauri::command]
pub fn import_staged_bytes(app: AppHandle, token: String) -> CmdResult<Response> {
    let path = staged_path(&app, &token, Kind::Pdf)?;
    let bytes = fs::read(path).map_err(|_| "la importación ya no está".to_string())?;
    Ok(Response::new(bytes))
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfText {
    token: String,
    original_name: String,
    metadata_title: Option<String>,
    pages: Vec<Page>,
    outline: Vec<OutlineItem>,
}

#[tauri::command]
pub async fn import_finish_pdf(
    app: AppHandle,
    state: State<'_, AppState>,
    text: PdfText,
) -> CmdResult<Prepared> {
    let staged = staged_path(&app, &text.token, Kind::Pdf)?;
    let size = fs::metadata(&staged)
        .map_err(|_| "la importación ya no está".to_string())?
        .len();
    let PdfText {
        token,
        original_name,
        metadata_title,
        pages,
        outline,
    } = text;
    let ex = tauri::async_runtime::spawn_blocking(move || kaizu_core::pdf::build(pages, outline))
        .await
        .map_err(err)?
        .map_err(err)?;
    let name: String = original_name.chars().take(255).collect();
    let title = library::pick_title(metadata_title.as_deref(), &name);
    let file_name = format!("{token}.pdf");
    let doc = NewDocument {
        hash: &token,
        kind: Kind::Pdf,
        title: &title,
        file_name: &file_name,
        original_name: &name,
        size_bytes: size,
    };
    store(&app, &state, &staged, &doc, &ex)
}

#[tauri::command]
pub fn import_cancel(app: AppHandle, token: String) -> CmdResult<()> {
    let path = staged_path(&app, &token, Kind::Pdf)?;
    let _ = fs::remove_file(path);
    Ok(())
}

#[tauri::command]
pub fn library_list(state: State<'_, AppState>) -> CmdResult<Vec<DocumentSummary>> {
    with_db(&state, |db| library::list(db))
}

#[tauri::command]
pub fn library_delete(app: AppHandle, state: State<'_, AppState>, id: i64) -> CmdResult<()> {
    let file = with_db(&state, |db| library::delete(db, id))?;
    if let Some(name) = file {
        let path = library_dir(&app)?.join(name);
        if let Err(e) = fs::remove_file(&path) {
            log::warn!("no pude borrar la copia {}: {e}", path.display());
        }
    }
    Ok(())
}

#[tauri::command]
pub fn library_rename(state: State<'_, AppState>, id: i64, title: String) -> CmdResult<bool> {
    with_db(&state, |db| library::rename(db, id, &title))
}

/// Bytes de la copia guardada, para mostrar el PDF.
#[tauri::command]
pub fn document_bytes(app: AppHandle, state: State<'_, AppState>, id: i64) -> CmdResult<Response> {
    let (name, _) =
        with_db(&state, |db| library::stored_file(db, id))?.ok_or("ese documento ya no está")?;
    let bytes = fs::read(library_dir(&app)?.join(name))
        .map_err(|_| "no encontré la copia del documento".to_string())?;
    Ok(Response::new(bytes))
}

#[tauri::command]
pub fn document_blocks(state: State<'_, AppState>, id: i64) -> CmdResult<Vec<StoredBlock>> {
    with_db(&state, |db| library::blocks(db, id))
}

#[tauri::command]
pub fn document_sections(state: State<'_, AppState>, id: i64) -> CmdResult<Vec<StoredSection>> {
    with_db(&state, |db| library::sections(db, id))
}

#[tauri::command]
pub fn search_documents(
    state: State<'_, AppState>,
    query: String,
    document_id: Option<i64>,
    limit: Option<u32>,
) -> CmdResult<Vec<Hit>> {
    with_db(&state, |db| {
        search::search(db, &query, document_id, limit.unwrap_or(30))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn solo_acepta_huellas_validas() {
        assert!(check_token(&"a".repeat(64)).is_ok());
        assert!(check_token("../../secreto").is_err());
        assert!(check_token(&"g".repeat(64)).is_err());
    }
}
