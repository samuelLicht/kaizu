//! IA local (fase 2): instalar con permiso, arrancar el motor y preguntar a
//! tus documentos con citas. Todo corre en tu equipo; nada sale a internet
//! salvo la descarga del motor y de los modelos, que pides tú.

pub mod concepts;
mod engine;
pub mod hardware;
mod setup;

use std::collections::HashSet;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use kaizu_core::ai::{self, Plan};
use kaizu_core::profile::Hardware;
use kaizu_core::{ask, vectors};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::AppState;
use engine::Engines;
use hardware::Gpu;
use setup::Paths;

type CmdResult<T> = Result<T, String>;

pub const CANCELLED: &str = "cancelado";

/// Minutos sin uso antes de apagar el motor y soltar la memoria.
const IDLE: Duration = Duration::from_secs(10 * 60);
/// Fragmentos por tanda de vectores (decisión 025).
const BATCH: u32 = 16;
/// Fragmentos que trae cada búsqueda antes de unirlas.
const CANDIDATES: u32 = 20;

/// Los programas de consola (curl, llama-server) no abren ventana negra.
pub trait NoWindow {
    fn no_window(&mut self) -> &mut Self;
}

impl NoWindow for Command {
    fn no_window(&mut self) -> &mut Self {
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            self.creation_flags(CREATE_NO_WINDOW);
        }
        self
    }
}

/// Paso de la instalación, para que la interfaz lo diga en palabras.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Step {
    Engine,
    Devices,
    Embed,
    Chat,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetupState {
    pub running: bool,
    pub step: Option<Step>,
    /// Comprobando la huella del archivo recién bajado.
    pub verifying: bool,
    pub item: String,
    pub done_bytes: u64,
    pub total_bytes: u64,
    pub error: Option<String>,
}

#[derive(Clone, Default)]
pub struct Progress(Arc<Mutex<SetupState>>);

impl Progress {
    fn update(&self, f: impl FnOnce(&mut SetupState)) {
        if let Ok(mut s) = self.0.lock() {
            f(&mut s);
        }
    }
    pub fn begin(&self, step: Step, item: &str, total: u64) {
        self.update(|s| {
            s.step = Some(step);
            s.verifying = false;
            s.item = item.to_string();
            s.done_bytes = 0;
            s.total_bytes = total;
        });
    }
    pub fn set_bytes(&self, n: u64) {
        self.update(|s| s.done_bytes = n.min(s.total_bytes.max(n)));
    }
    pub fn set_verifying(&self) {
        self.update(|s| s.verifying = true);
    }
    fn snapshot(&self) -> SetupState {
        self.0.lock().map(|s| s.clone()).unwrap_or_default()
    }
}

pub struct AiRuntime {
    paths: Paths,
    plan: Plan,
    gpu: Option<Gpu>,
    ram_bytes: u64,
    progress: Progress,
    cancel: Mutex<Arc<AtomicBool>>,
    engines: Mutex<Option<Engines>>,
    indexing: AtomicBool,
    index_error: Mutex<Option<String>>,
    proposing: AtomicBool,
    pauses: Mutex<HashSet<i64>>,
}

impl AiRuntime {
    pub fn new(root: std::path::PathBuf) -> Self {
        let gpu = hardware::best_gpu();
        let ram_bytes = hardware::ram_bytes();
        let hw = Hardware {
            ram_bytes,
            vram_bytes: gpu.as_ref().map(|g| g.vram_bytes),
        };
        let plan = ai::plan(hw);
        log::info!(
            "tarjeta: {gpu:?}; plan de IA: {} con {:?}",
            plan.chat.name,
            plan.engine
        );
        Self {
            paths: Paths { root },
            plan,
            gpu,
            ram_bytes,
            progress: Progress::default(),
            cancel: Mutex::new(Arc::new(AtomicBool::new(false))),
            engines: Mutex::new(None),
            indexing: AtomicBool::new(false),
            index_error: Mutex::new(None),
            proposing: AtomicBool::new(false),
            pauses: Mutex::new(HashSet::new()),
        }
    }

    pub fn hardware(&self) -> Hardware {
        Hardware {
            ram_bytes: self.ram_bytes,
            vram_bytes: self.gpu.as_ref().map(|g| g.vram_bytes),
        }
    }

    fn request_pause(&self, document_id: i64) {
        if let Ok(mut p) = self.pauses.lock() {
            p.insert(document_id);
        }
    }

    fn clear_pause(&self, document_id: i64) {
        if let Ok(mut p) = self.pauses.lock() {
            p.remove(&document_id);
        }
    }

    /// True si pediste pausar ese documento; la pausa se consume.
    fn take_pause(&self, document_id: i64) -> bool {
        self.pauses
            .lock()
            .map(|mut p| p.remove(&document_id))
            .unwrap_or(false)
    }

    fn installed(&self) -> bool {
        setup::server_exe(&self.paths, self.plan.engine).is_some()
            && setup::model_ready(&self.paths, &self.plan.chat)
            && setup::model_ready(&self.paths, &self.plan.embed)
    }

    fn remaining_bytes(&self) -> u64 {
        let mut n = 0;
        if setup::server_exe(&self.paths, self.plan.engine).is_none() {
            n += self.plan.engine.approx_bytes();
        }
        for m in [&self.plan.chat, &self.plan.embed] {
            if !setup::model_ready(&self.paths, m) {
                n += m.size_bytes;
            }
        }
        n
    }

    /// Usa el motor, arrancándolo si hace falta. Un solo trabajo a la vez.
    fn with_engines<T>(
        &self,
        f: impl FnOnce(&mut Engines) -> Result<T, String>,
    ) -> Result<T, String> {
        let mut guard = self
            .engines
            .lock()
            .map_err(|_| "el motor quedó bloqueado".to_string())?;
        if guard.as_mut().is_some_and(|e| !e.alive()) {
            *guard = None;
        }
        if guard.is_none() {
            if !self.installed() {
                return Err("La IA local todavía no está instalada.".into());
            }
            let exe = setup::server_exe(&self.paths, self.plan.engine)
                .ok_or("el motor no está instalado")?;
            *guard = Some(engine::start(&exe, &self.plan, &self.paths)?);
        }
        let engines = guard.as_mut().expect("motor arrancado");
        let out = f(engines);
        engines.last_used = std::time::Instant::now();
        out
    }

    /// Apaga el motor si lleva un rato sin uso.
    fn stop_if_idle(&self) {
        if self.indexing.load(Ordering::SeqCst) || self.proposing.load(Ordering::SeqCst) {
            return;
        }
        if let Ok(mut guard) = self.engines.try_lock() {
            if guard.as_ref().is_some_and(|e| e.last_used.elapsed() > IDLE) {
                log::info!("motor de IA sin uso: se apaga");
                *guard = None;
            }
        }
    }

    pub fn shutdown(&self) {
        self.cancel_setup();
        if let Ok(mut guard) = self.engines.lock() {
            *guard = None;
        }
    }

    fn cancel_setup(&self) {
        if let Ok(c) = self.cancel.lock() {
            c.store(true, Ordering::SeqCst);
        }
    }
}

/// Arranca el vigilante que apaga el motor tras unos minutos sin uso.
pub fn start_idle_watch(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(30));
        app.state::<AppState>().ai.stop_if_idle();
    });
}

/// Calcula los vectores que falten, de a tandas, en segundo plano.
pub fn kick_indexing(app: &AppHandle) {
    let state = app.state::<AppState>();
    if !state.ai.installed() || state.ai.indexing.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let state = app.state::<AppState>();
        let ai = &state.ai;
        let model = ai.plan.embed.key;
        if let Ok(mut e) = ai.index_error.lock() {
            *e = None;
        }
        let result = (|| -> Result<(), String> {
            loop {
                let batch = {
                    let db = state.db.lock().map_err(|_| "la base quedó bloqueada")?;
                    vectors::pending(&db, model, BATCH).map_err(|e| e.to_string())?
                };
                if batch.is_empty() {
                    return Ok(());
                }
                let texts: Vec<String> = batch.iter().map(|p| p.text.clone()).collect();
                let vecs = ai.with_engines(|e| engine::embed(&e.embed, &texts))?;
                let items: Vec<(i64, Vec<f32>)> =
                    batch.iter().map(|p| p.chunk_id).zip(vecs).collect();
                let mut db = state.db.lock().map_err(|_| "la base quedó bloqueada")?;
                vectors::store(&mut db, model, &items).map_err(|e| e.to_string())?;
            }
        })();
        if let Err(e) = result {
            log::warn!("no pude calcular los vectores: {e}");
            if let Ok(mut slot) = ai.index_error.lock() {
                *slot = Some(e);
            }
        }
        ai.indexing.store(false, Ordering::SeqCst);
        let _ = app.emit("ai-index-done", ());
    });
}

/// Al abrir Kaizu, termina los vectores que hayan quedado a medias.
pub fn resume_indexing(app: &AppHandle) {
    let state = app.state::<AppState>();
    let pending = state
        .db
        .lock()
        .ok()
        .and_then(|db| vectors::pending(&db, state.ai.plan.embed.key, 1).ok())
        .is_some_and(|p| !p.is_empty());
    if pending {
        kick_indexing(app);
    }
}

// ------------------------------------------------------------------ comandos

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelInfo {
    name: &'static str,
    size_bytes: u64,
    ready: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiStatus {
    gpu: Option<Gpu>,
    ram_bytes: u64,
    uses_gpu: bool,
    chat: ModelInfo,
    embed: ModelInfo,
    engine_ready: bool,
    download_bytes: u64,
    remaining_bytes: u64,
    installed: bool,
    setup: SetupState,
    running: bool,
    vectors_done: u64,
    vectors_total: u64,
    indexing: bool,
    index_error: Option<String>,
}

#[tauri::command]
pub fn ai_status(state: State<'_, AppState>) -> CmdResult<AiStatus> {
    let ai = &state.ai;
    let (vectors_done, vectors_total) = state
        .db
        .lock()
        .ok()
        .and_then(|db| vectors::progress(&db, ai.plan.embed.key).ok())
        .unwrap_or((0, 0));
    let running = ai.engines.try_lock().map(|g| g.is_some()).unwrap_or(true);
    Ok(AiStatus {
        gpu: ai.gpu.clone(),
        ram_bytes: ai.ram_bytes,
        uses_gpu: ai.plan.uses_gpu(),
        chat: ModelInfo {
            name: ai.plan.chat.name,
            size_bytes: ai.plan.chat.size_bytes,
            ready: setup::model_ready(&ai.paths, &ai.plan.chat),
        },
        embed: ModelInfo {
            name: ai.plan.embed.name,
            size_bytes: ai.plan.embed.size_bytes,
            ready: setup::model_ready(&ai.paths, &ai.plan.embed),
        },
        engine_ready: setup::server_exe(&ai.paths, ai.plan.engine).is_some(),
        download_bytes: ai.plan.download_bytes(),
        remaining_bytes: ai.remaining_bytes(),
        installed: ai.installed(),
        setup: ai.progress.snapshot(),
        running,
        vectors_done,
        vectors_total,
        indexing: ai.indexing.load(Ordering::SeqCst),
        index_error: ai.index_error.lock().ok().and_then(|e| e.clone()),
    })
}

/// Empieza la descarga. Solo la llama el botón que muestra el tamaño.
#[tauri::command]
pub fn ai_install(app: AppHandle, state: State<'_, AppState>) -> CmdResult<()> {
    let ai = &state.ai;
    if ai.progress.snapshot().running {
        return Ok(());
    }
    let cancel = Arc::new(AtomicBool::new(false));
    if let Ok(mut c) = ai.cancel.lock() {
        *c = cancel.clone();
    }
    ai.progress.update(|s| {
        *s = SetupState {
            running: true,
            ..Default::default()
        }
    });
    std::thread::spawn(move || {
        let state = app.state::<AppState>();
        let ai = &state.ai;
        let result = setup::run(&ai.paths, &ai.plan, &ai.progress, cancel);
        ai.progress.update(|s| {
            s.running = false;
            s.error = result.as_ref().err().cloned();
            if result.is_ok() {
                s.step = None;
            }
        });
        if result.is_ok() {
            log::info!("IA local instalada");
            kick_indexing(&app);
            concepts::kick(&app);
        }
        let _ = app.emit("ai-setup-done", ());
    });
    Ok(())
}

#[tauri::command]
pub fn ai_cancel(state: State<'_, AppState>) {
    state.ai.cancel_setup();
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Delta<'a> {
    request_id: u32,
    delta: &'a str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AskResult {
    answer: String,
    not_found: bool,
    sources: Vec<ask::Source>,
    /// Números de los fragmentos citados, en el orden en que aparecen.
    cited: Vec<usize>,
    /// Citas a fragmentos que no se entregaron; se quitaron de la respuesta.
    removed: usize,
}

fn ask_blocking(
    app: &AppHandle,
    question: &str,
    document: Option<i64>,
    request_id: u32,
) -> Result<AskResult, String> {
    let state = app.state::<AppState>();
    let ai = &state.ai;
    let question = question.trim();
    if question.is_empty() {
        return Err("escribe una pregunta".into());
    }
    if question.chars().count() > 1000 {
        return Err("la pregunta es muy larga; resúmela en una o dos frases".into());
    }
    let model = ai.plan.embed.key;
    let query = vectors::query_text(question);
    let qvec = ai
        .with_engines(|e| engine::embed(&e.embed, &[query]))?
        .pop()
        .unwrap_or_default();

    let sources = {
        let db = state.db.lock().map_err(|_| "la base quedó bloqueada")?;
        let words =
            ask::keyword_ranking(&db, question, document, CANDIDATES).map_err(|e| e.to_string())?;
        let meaning: Vec<i64> = vectors::nearest(&db, model, &qvec, document, CANDIDATES as usize)
            .map_err(|e| e.to_string())?
            .into_iter()
            .map(|(id, _)| id)
            .collect();
        let fused = ask::fuse(&[&words, &meaning]);
        let top: Vec<i64> = fused.into_iter().take(ask::SOURCES).collect();
        ask::load_sources(&db, &top).map_err(|e| e.to_string())?
    };
    if sources.is_empty() {
        return Ok(AskResult {
            answer: ask::NOT_FOUND.into(),
            not_found: true,
            sources,
            cited: Vec::new(),
            removed: 0,
        });
    }

    let system = ask::system_prompt();
    let user = ask::user_prompt(question, &sources);
    let full = ai.with_engines(|e| {
        engine::chat_stream(&e.chat, &system, &user, |delta| {
            let _ = app.emit("ai-answer", Delta { request_id, delta });
            true
        })
    })?;
    let n = sources.len();
    let (cited, removed) = ask::citations(&full, n);
    let answer = ask::strip_invalid(full.trim(), n);
    let not_found = ask::is_not_found(&answer);
    Ok(AskResult {
        answer: if not_found {
            ask::NOT_FOUND.into()
        } else {
            answer
        },
        not_found,
        sources: if not_found { Vec::new() } else { sources },
        cited: if not_found { Vec::new() } else { cited },
        removed,
    })
}

#[tauri::command]
pub async fn ai_ask(
    app: AppHandle,
    question: String,
    document_id: Option<i64>,
    request_id: u32,
) -> CmdResult<AskResult> {
    tauri::async_runtime::spawn_blocking(move || {
        ask_blocking(&app, &question, document_id, request_id)
    })
    .await
    .map_err(|e| e.to_string())?
}
