//! «Actualizar»: Kaizu se actualiza desde la carpeta del proyecto en tu PC.
//! Baja los cambios de GitHub con tu propio git, compila el instalador y lo
//! abre. Nada pasa por servicios de terceros.

use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime};

use kaizu_core::db::Connection;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::AppState;

type CmdResult<T> = Result<T, String>;

/// Lo más largo que se muestra de una línea del registro.
const LINE_MAX: usize = 160;
/// Clave en `settings` con la carpeta del proyecto que eligió el usuario.
const FOLDER_KEY: &str = "update.repo_dir";

#[derive(Default)]
pub struct UpdateRuntime {
    busy: AtomicBool,
    progress: Mutex<UpdateProgress>,
}

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheck {
    /// Carpeta del proyecto que se usa para actualizar.
    pub folder: String,
    /// Cambios en GitHub que tu carpeta todavía no tiene.
    pub behind: usize,
    /// Resumen en palabras: «2 novedades y 1 arreglo».
    pub summary: String,
    /// La carpeta tiene cambios sin guardar en git: no se actualiza encima.
    pub dirty: bool,
    /// Kaizu corre con `pnpm dev`: se bajan los cambios, pero no se instala.
    pub dev: bool,
    /// Versión de esta app.
    pub installed: String,
    /// Versión que hay en la carpeta, si se pudo leer.
    pub folder_version: Option<String>,
    /// La carpeta ya tiene una versión más nueva que la instalada (por ejemplo,
    /// porque hiciste `git pull` a mano): falta compilarla e instalarla.
    pub pending_build: bool,
}

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgress {
    pub running: bool,
    /// Paso actual, dicho para personas.
    pub step: String,
    /// Última línea de lo que está haciendo, para ver que avanza.
    pub line: String,
    pub done: bool,
    pub error: Option<String>,
}

/// Error que la interfaz reconoce para pedir la carpeta del proyecto.
pub const NO_FOLDER: &str = "sin-carpeta";

/// Carpeta donde se compiló esta copia, si existe en este equipo.
fn built_from() -> Option<PathBuf> {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("..");
    root.canonicalize().ok().map(simplify)
}

/// En Windows, canonicalize deja `\\?\C:\…`, que git y pnpm no siempre aceptan.
fn simplify(path: PathBuf) -> PathBuf {
    let text = path.to_string_lossy();
    match text.strip_prefix(r"\\?\") {
        Some(rest) if !rest.starts_with("UNC") => PathBuf::from(rest),
        _ => path,
    }
}

/// ¿El remoto `origin` es el repositorio de Kaizu?
pub fn is_kaizu_remote(url: &str) -> bool {
    let url = url.trim().trim_end_matches('/').to_lowercase();
    let url = url.strip_suffix(".git").unwrap_or(&url);
    url.ends_with("/kaizu") || url.ends_with(":kaizu") || url.ends_with("samuellicht/kaizu")
}

/// Revisa que la carpeta sea un clon de Kaizu.
fn validate(dir: &Path) -> CmdResult<PathBuf> {
    if !dir.join(".git").exists() {
        return Err(
            "Esa carpeta no es un repositorio de git. Elige la carpeta donde clonaste kaizu."
                .into(),
        );
    }
    let remote = output("git", &["remote", "get-url", "origin"], dir)
        .map_err(|_| "Esa carpeta no tiene un remoto origin de GitHub.".to_string())?;
    if !is_kaizu_remote(&remote) {
        return Err(
            "Esa carpeta es de otro proyecto. Elige la carpeta donde clonaste kaizu.".into(),
        );
    }
    Ok(dir.to_path_buf())
}

fn saved_folder(db: &Connection) -> Option<PathBuf> {
    db.query_row(
        "SELECT value FROM settings WHERE key = ?1",
        [FOLDER_KEY],
        |r| r.get::<_, String>(0),
    )
    .ok()
    .map(PathBuf::from)
}

/// La carpeta que eligió el usuario; si no eligió, la carpeta donde se compiló.
fn repo_root(state: &AppState) -> CmdResult<PathBuf> {
    let saved = {
        let db = state
            .db
            .lock()
            .map_err(|_| "la base de datos quedó bloqueada".to_string())?;
        saved_folder(&db)
    };
    saved
        .into_iter()
        .chain(built_from())
        .find(|dir| dir.join(".git").exists())
        .ok_or_else(|| NO_FOLDER.into())
}

fn tool(name: &str) -> Command {
    // pnpm en Windows es un .cmd.
    let program = if cfg!(windows) && name == "pnpm" {
        "pnpm.cmd"
    } else {
        name
    };
    let mut cmd = Command::new(program);
    hide_console(&mut cmd);
    // Que git nunca se quede esperando una contraseña en una ventana oculta.
    cmd.env("GIT_TERMINAL_PROMPT", "0")
        .env("NO_COLOR", "1")
        .env("FORCE_COLOR", "0")
        .env("CARGO_TERM_COLOR", "never");
    cmd
}

fn hide_console(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    let _ = cmd;
}

fn missing(name: &str, err: std::io::Error) -> String {
    if err.kind() == std::io::ErrorKind::NotFound {
        format!("No encontré {name} en tu PC. Revisa que esté instalado y en el PATH.")
    } else {
        format!("No pude ejecutar {name}: {err}")
    }
}

/// Ejecuta y devuelve lo que escribió, o el error con su última línea.
fn output(name: &str, args: &[&str], dir: &Path) -> CmdResult<String> {
    let out = tool(name)
        .args(args)
        .current_dir(dir)
        .output()
        .map_err(|e| missing(name, e))?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    } else {
        let err = String::from_utf8_lossy(&out.stderr);
        Err(format!("{name} falló: {}", last_line(&err)))
    }
}

/// Una línea que explica el fallo, no el aviso genérico de pnpm al final.
pub fn is_error_line(line: &str) -> bool {
    let lower = line.to_lowercase();
    lower.contains("error")
        && !lower.contains("elifecycle")
        && !lower.contains("err_pnpm_recursive")
}

pub fn last_line(text: &str) -> String {
    let line = text
        .lines()
        .map(str::trim)
        .rfind(|l| !l.is_empty())
        .unwrap_or("");
    let mut cut: String = line.chars().take(LINE_MAX).collect();
    if line.chars().count() > LINE_MAX {
        cut.push('…');
    }
    cut
}

/// «2 novedades y 1 arreglo» a partir de los títulos de los cambios.
pub fn summarize(subjects: &[&str]) -> String {
    let (mut feats, mut fixes, mut others) = (0, 0, 0);
    for subject in subjects {
        let kind = subject
            .split([':', '(', '!'])
            .next()
            .unwrap_or("")
            .trim()
            .to_lowercase();
        match kind.as_str() {
            "feat" => feats += 1,
            "fix" => fixes += 1,
            _ => others += 1,
        }
    }
    let part = |n: usize, one: &str, many: &str| match n {
        0 => None,
        1 => Some(format!("1 {one}")),
        n => Some(format!("{n} {many}")),
    };
    let parts: Vec<String> = [
        part(feats, "novedad", "novedades"),
        part(fixes, "arreglo", "arreglos"),
        part(others, "mejora interna", "mejoras internas"),
    ]
    .into_iter()
    .flatten()
    .collect();
    match parts.as_slice() {
        [] => String::new(),
        [one] => one.clone(),
        [rest @ .., last] => format!("{} y {last}", rest.join(", ")),
    }
}

/// ¿Alguno de los archivos cambiados es este?
/// Lee la versión del `Cargo.toml` de la raíz del proyecto.
pub fn workspace_version(cargo_toml: &str) -> Option<String> {
    cargo_toml.lines().find_map(|line| {
        let rest = line
            .trim()
            .strip_prefix("version")?
            .trim_start()
            .strip_prefix('=')?;
        Some(rest.trim().trim_matches('"').to_string()).filter(|v| !v.is_empty())
    })
}

/// Verdadero si `a` es una versión más nueva que `b` (números separados por puntos).
pub fn is_newer(a: &str, b: &str) -> bool {
    let parts = |v: &str| -> Vec<u64> {
        v.split('.')
            .map(|p| p.trim().parse().unwrap_or(0))
            .collect()
    };
    parts(a) > parts(b)
}

/// El instalador más nuevo, hecho después de `since`.
pub fn pick_installer(found: Vec<(PathBuf, SystemTime)>, since: SystemTime) -> Option<PathBuf> {
    found
        .into_iter()
        .filter(|(path, when)| {
            *when >= since
                && path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|n| n.ends_with("-setup.exe"))
        })
        .max_by_key(|(_, when)| *when)
        .map(|(path, _)| path)
}

fn installers(root: &Path) -> Vec<(PathBuf, SystemTime)> {
    let dir = root
        .join("target")
        .join("release")
        .join("bundle")
        .join("nsis");
    std::fs::read_dir(dir)
        .map(|entries| {
            entries
                .flatten()
                .filter_map(|e| {
                    let when = e.metadata().ok()?.modified().ok()?;
                    Some((e.path(), when))
                })
                .collect()
        })
        .unwrap_or_default()
}

/// Guarda la carpeta del proyecto que eligió el usuario.
#[tauri::command]
pub fn update_set_folder(path: String, state: State<'_, AppState>) -> CmdResult<String> {
    let dir = validate(Path::new(path.trim()))?;
    let text = dir.to_string_lossy().into_owned();
    let db = state
        .db
        .lock()
        .map_err(|_| "la base de datos quedó bloqueada".to_string())?;
    db.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [FOLDER_KEY, text.as_str()],
    )
    .map_err(|e| e.to_string())?;
    Ok(text)
}

#[tauri::command]
pub async fn update_check(app: AppHandle) -> CmdResult<UpdateCheck> {
    tauri::async_runtime::spawn_blocking(move || check(&app.state::<AppState>()))
        .await
        .map_err(|e| e.to_string())?
}

fn check(state: &AppState) -> CmdResult<UpdateCheck> {
    let root = repo_root(state)?;
    output("git", &["fetch", "--quiet", "origin"], &root).map_err(|e| {
        format!("No pude revisar GitHub ({e}). Revisa tu internet y que git pull funcione en tu carpeta kaizu.")
    })?;
    output("git", &["rev-parse", "--abbrev-ref", "@{u}"], &root).map_err(|_| {
        "Tu carpeta kaizu no sigue ninguna rama de GitHub. Ejecuta git branch --set-upstream-to=origin/main main en ella y vuelve a intentar.".to_string()
    })?;
    let behind = output("git", &["rev-list", "--count", "HEAD..@{u}"], &root)?
        .trim()
        .parse()
        .unwrap_or(0);
    let log = output("git", &["log", "--format=%s", "HEAD..@{u}"], &root)?;
    let subjects: Vec<&str> = log.lines().filter(|l| !l.trim().is_empty()).collect();
    let dirty = !output(
        "git",
        &["status", "--porcelain", "--untracked-files=no"],
        &root,
    )?
    .trim()
    .is_empty();
    let installed = env!("CARGO_PKG_VERSION").to_string();
    let folder_version = std::fs::read_to_string(root.join("Cargo.toml"))
        .ok()
        .and_then(|text| workspace_version(&text));
    let pending_build = behind == 0
        && !cfg!(debug_assertions)
        && folder_version
            .as_deref()
            .is_some_and(|v| is_newer(v, &installed));
    Ok(UpdateCheck {
        folder: root.to_string_lossy().into_owned(),
        behind,
        summary: summarize(&subjects),
        dirty,
        dev: cfg!(debug_assertions),
        installed,
        folder_version,
        pending_build,
    })
}

#[tauri::command]
pub fn update_status(state: State<'_, AppState>) -> UpdateProgress {
    state
        .update
        .progress
        .lock()
        .map(|p| p.clone())
        .unwrap_or_default()
}

#[tauri::command]
pub fn update_start(app: AppHandle, state: State<'_, AppState>) -> CmdResult<()> {
    if state.update.busy.swap(true, Ordering::SeqCst) {
        return Err("Ya se está actualizando.".into());
    }
    let handle = app.clone();
    std::thread::Builder::new()
        .name("kaizu-actualizar".into())
        .spawn(move || {
            let result = run(&handle);
            if let Err(e) = &result {
                log::warn!("la actualización falló: {e}");
            }
            set(&handle, |p| {
                p.running = false;
                p.done = result.is_ok();
                p.error = result.as_ref().err().cloned();
                if let Ok((step, _)) = &result {
                    p.step = step.clone();
                }
            });
            handle
                .state::<AppState>()
                .update
                .busy
                .store(false, Ordering::SeqCst);
            if let Ok((_, Some(installer))) = result {
                open_installer(&handle, &installer);
            }
        })
        .map_err(|e| {
            state.update.busy.store(false, Ordering::SeqCst);
            e.to_string()
        })?;
    Ok(())
}

/// Abre el instalador y cierra Kaizu para que pueda reemplazarla.
fn open_installer(app: &AppHandle, installer: &Path) {
    match Command::new(installer).spawn() {
        Ok(_) => {
            let handle = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(1500));
                handle.exit(0);
            });
        }
        Err(e) => set(app, |p| {
            p.done = false;
            p.error = Some(format!(
                "No pude abrir el instalador ({e}). Está en {}",
                installer.display()
            ));
        }),
    }
}

fn set(app: &AppHandle, change: impl FnOnce(&mut UpdateProgress)) {
    let state = app.state::<AppState>();
    let snapshot = {
        let Ok(mut progress) = state.update.progress.lock() else {
            return;
        };
        change(&mut progress);
        progress.clone()
    };
    let _ = app.emit("update-progress", snapshot);
}

fn step(app: &AppHandle, text: &str) {
    set(app, |p| {
        p.step = text.into();
        p.line.clear();
    });
}

/// Los pasos de la actualización. Devuelve el texto final y el instalador.
fn run(app: &AppHandle) -> CmdResult<(String, Option<PathBuf>)> {
    set(app, |p| {
        *p = UpdateProgress {
            running: true,
            ..Default::default()
        }
    });
    let root = repo_root(&app.state::<AppState>())?;
    let log_dir = app.path().app_log_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&log_dir).map_err(|e| e.to_string())?;
    let log_path = log_dir.join("actualizacion.log");
    let log = Arc::new(Mutex::new(
        std::fs::File::create(&log_path).map_err(|e| e.to_string())?,
    ));
    steps(app, &root, &log).map_err(|e| {
        format!(
            "{}. El detalle completo está en {}",
            e.trim_end_matches('.'),
            log_path.display()
        )
    })
}

fn steps(
    app: &AppHandle,
    root: &Path,
    log: &Arc<Mutex<std::fs::File>>,
) -> CmdResult<(String, Option<PathBuf>)> {
    let (root, log) = (root.to_path_buf(), log.clone());
    step(app, "Bajando los cambios de GitHub");
    stream(app, &log, "git", &["pull", "--ff-only"], &root).map_err(|e| {
        format!("{e}. Si cambiaste archivos en tu carpeta kaizu, guárdalos con git o descártalos y vuelve a intentar.")
    })?;

    // Siempre: si alguien hizo git pull a mano, el lockfile ya no sale en el
    // diff pero node_modules puede seguir viejo. Si está al día tarda segundos.
    step(app, "Revisando las dependencias de la interfaz");
    stream(app, &log, "pnpm", &["install", "--frozen-lockfile"], &root)?;

    if cfg!(debug_assertions) {
        return Ok((
            "Cambios bajados. Cierra pnpm dev y ábrelo de nuevo para verlos.".into(),
            None,
        ));
    }

    step(app, "Compilando la versión nueva (tarda unos minutos)");
    let started = SystemTime::now() - Duration::from_secs(5);
    stream(app, &log, "pnpm", &["build"], &root)?;

    let installer = pick_installer(installers(&root), started).ok_or_else(|| {
        "Compiló, pero no encontré el instalador nuevo en target\\release\\bundle\\nsis."
            .to_string()
    })?;
    Ok((
        "Listo. Se abre el instalador y Kaizu se cierra para que la actualice.".into(),
        Some(installer),
    ))
}

/// Ejecuta mostrando su última línea en la app y guardándolo todo en el registro.
fn stream(
    app: &AppHandle,
    log: &Arc<Mutex<std::fs::File>>,
    name: &str,
    args: &[&str],
    dir: &Path,
) -> CmdResult<()> {
    if let Ok(mut file) = log.lock() {
        let _ = writeln!(file, "\n> {name} {}", args.join(" "));
    }
    let mut child = tool(name)
        .args(args)
        .current_dir(dir)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| missing(name, e))?;
    let last = Arc::new(Mutex::new(String::new()));
    let readers: Vec<_> = [
        child
            .stdout
            .take()
            .map(|s| Box::new(s) as Box<dyn std::io::Read + Send>),
        child
            .stderr
            .take()
            .map(|s| Box::new(s) as Box<dyn std::io::Read + Send>),
    ]
    .into_iter()
    .flatten()
    .map(|pipe| {
        let (app, log, last) = (app.clone(), log.clone(), last.clone());
        std::thread::spawn(move || {
            for line in BufReader::new(pipe).lines().map_while(Result::ok) {
                if let Ok(mut file) = log.lock() {
                    let _ = writeln!(file, "{line}");
                }
                let shown = last_line(&line);
                if shown.is_empty() {
                    continue;
                }
                if let Ok(mut l) = last.lock() {
                    if l.is_empty() || !is_error_line(&l) || is_error_line(&shown) {
                        *l = shown.clone();
                    }
                }
                set(&app, |p| p.line = shown);
            }
        })
    })
    .collect();
    let status = child.wait().map_err(|e| e.to_string())?;
    for reader in readers {
        let _ = reader.join();
    }
    if status.success() {
        Ok(())
    } else {
        let line = last.lock().map(|l| l.clone()).unwrap_or_default();
        Err(if line.is_empty() {
            format!("{name} falló")
        } else {
            format!("{name} falló: {line}")
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resume_los_cambios_en_espanol() {
        assert_eq!(
            summarize(&["feat(ui): x", "fix: y", "feat: z", "docs: w"]),
            "2 novedades, 1 arreglo y 1 mejora interna"
        );
        assert_eq!(summarize(&["fix: a"]), "1 arreglo");
        assert_eq!(summarize(&[]), "");
    }

    #[test]
    fn elige_el_instalador_nuevo() {
        let start = SystemTime::UNIX_EPOCH + Duration::from_secs(100);
        let old = (
            PathBuf::from("Kaizu_0.1.0_x64-setup.exe"),
            start - Duration::from_secs(10),
        );
        let new = (
            PathBuf::from("Kaizu_0.2.0_x64-setup.exe"),
            start + Duration::from_secs(10),
        );
        let other = (PathBuf::from("notas.txt"), start + Duration::from_secs(20));
        assert_eq!(
            pick_installer(vec![old.clone(), new.clone(), other], start),
            Some(new.0)
        );
        assert_eq!(pick_installer(vec![old], start), None);
    }

    #[test]
    fn lee_la_version_de_la_carpeta() {
        let toml = "[workspace]\nmembers = []\n\n[workspace.package]\nversion = \"0.6.0\"\nedition = \"2021\"\n";
        assert_eq!(workspace_version(toml).as_deref(), Some("0.6.0"));
        assert!(is_newer("0.6.0", "0.3.1"));
        assert!(is_newer("0.10.0", "0.9.2"));
        assert!(!is_newer("0.6.0", "0.6.0"));
        assert!(!is_newer("0.5.0", "0.6.0"));
    }

    #[test]
    fn prefiere_la_linea_con_el_error() {
        assert!(is_error_line("error TS2307: Cannot find module 'ts-fsrs'"));
        assert!(!is_error_line(
            " ELIFECYCLE  Command failed with exit code 1."
        ));
        assert!(!is_error_line("Compiling kaizu v0.6.0"));
    }

    #[test]
    fn acorta_las_lineas_largas() {
        let long = "a".repeat(200);
        assert_eq!(
            last_line(&format!("x\n{long}\n\n")).chars().count(),
            LINE_MAX + 1
        );
        assert_eq!(last_line("  hola  "), "hola");
    }

    #[test]
    fn reconoce_el_remoto_de_kaizu() {
        assert!(is_kaizu_remote(
            "https://github.com/samuelLicht/kaizu.git\n"
        ));
        assert!(is_kaizu_remote("git@github.com:samuelLicht/kaizu.git"));
        assert!(is_kaizu_remote("https://github.com/samuelLicht/kaizu"));
        assert!(!is_kaizu_remote("https://github.com/samuelLicht/nova.git"));
        assert!(!is_kaizu_remote(
            "https://github.com/samuelLicht/kaizu-otro"
        ));
    }
}
