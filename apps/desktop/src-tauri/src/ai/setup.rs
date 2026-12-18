//! Descarga e instalación de la IA local, siempre con permiso.
//!
//! - El motor (llama.cpp) sale de sus lanzamientos en GitHub; se usa la huella
//!   SHA-256 que GitHub publica para cada archivo y no se instala sin ella.
//! - Los modelos salen de Hugging Face, sin cuenta, con su huella fija.
//! - Se descarga con el curl que trae Windows, que retoma una descarga cortada.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use kaizu_core::ai::{Engine, ModelFile, Plan};
use kaizu_core::library::hash_file;

use super::{NoWindow, Progress, Step};

const RELEASES: &str = "https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=30";

/// Carpetas de la IA dentro de los datos de Kaizu.
#[derive(Clone)]
pub struct Paths {
    pub root: PathBuf,
}

impl Paths {
    pub fn models(&self) -> PathBuf {
        self.root.join("modelos")
    }
    pub fn model(&self, m: &ModelFile) -> PathBuf {
        self.models().join(m.file)
    }
    pub fn engine(&self, e: Engine) -> PathBuf {
        self.root.join(e.folder())
    }
    pub fn logs(&self) -> PathBuf {
        self.root.join("registros")
    }
}

/// El ejecutable del servidor, si el motor ya está instalado.
pub fn server_exe(paths: &Paths, engine: Engine) -> Option<PathBuf> {
    let dir = paths.engine(engine);
    if !dir.join("VERSION.txt").is_file() {
        return None;
    }
    find_file(&dir, server_name(), 4)
}

/// Un modelo está listo cuando el archivo final existe. Solo se le cambia el
/// nombre después de comprobar su huella, así que no hace falta medirla otra vez.
pub fn model_ready(paths: &Paths, m: &ModelFile) -> bool {
    fs::metadata(paths.model(m)).is_ok_and(|md| md.len() == m.size_bytes)
}

fn server_name() -> &'static str {
    if cfg!(windows) {
        "llama-server.exe"
    } else {
        "llama-server"
    }
}

fn find_file(dir: &Path, name: &str, depth: u32) -> Option<PathBuf> {
    let entries = fs::read_dir(dir).ok()?;
    let mut subdirs = Vec::new();
    for e in entries.flatten() {
        let p = e.path();
        if p.is_dir() {
            subdirs.push(p);
        } else if e.file_name().to_string_lossy().eq_ignore_ascii_case(name) {
            return Some(p);
        }
    }
    if depth == 0 {
        return None;
    }
    subdirs
        .into_iter()
        .find_map(|d| find_file(&d, name, depth - 1))
}

/// El curl del sistema. En Windows se usa el de System32, no uno del PATH.
fn curl() -> PathBuf {
    if cfg!(windows) {
        let root = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
        PathBuf::from(root).join("System32").join("curl.exe")
    } else {
        PathBuf::from("curl")
    }
}

/// Un archivo del lanzamiento de llama.cpp.
#[derive(Debug, Clone, PartialEq)]
pub struct Release {
    pub tag: String,
    pub name: String,
    pub url: String,
    pub size: u64,
    pub sha256: String,
}

/// Elige el lanzamiento más reciente que tenga el archivo y su huella.
pub fn pick_release(json: &serde_json::Value, suffix: &str) -> Option<Release> {
    json.as_array()?.iter().find_map(|r| {
        // llama.cpp publica cada compilación (b12887, b12888…) como "prerelease",
        // así que esas se aceptan; cualquier otra versión previa no.
        let tag = r["tag_name"].as_str()?;
        let build =
            tag.len() > 1 && tag.starts_with('b') && tag[1..].chars().all(|c| c.is_ascii_digit());
        if r["draft"].as_bool().unwrap_or(false)
            || (r["prerelease"].as_bool().unwrap_or(false) && !build)
        {
            return None;
        }
        r["assets"].as_array()?.iter().find_map(|a| {
            let name = a["name"].as_str()?;
            if !name.ends_with(suffix) {
                return None;
            }
            let sha = a["digest"].as_str()?.strip_prefix("sha256:")?;
            if sha.len() != 64 || !sha.chars().all(|c| c.is_ascii_hexdigit()) {
                return None;
            }
            let url = a["browser_download_url"].as_str()?;
            if !url.starts_with("https://github.com/ggml-org/llama.cpp/releases/download/") {
                return None;
            }
            Some(Release {
                tag: tag.to_string(),
                name: name.to_string(),
                url: url.to_string(),
                size: a["size"].as_u64().unwrap_or(0),
                sha256: sha.to_ascii_lowercase(),
            })
        })
    })
}

fn find_release(engine: Engine) -> Result<Release, String> {
    let out = Command::new(curl())
        .args([
            "-sS",
            "-L",
            "--fail",
            "--max-time",
            "60",
            "-H",
            "User-Agent: kaizu",
            "-H",
            "Accept: application/vnd.github+json",
            RELEASES,
        ])
        .stdin(Stdio::null())
        .no_window()
        .output()
        .map_err(|e| format!("no pude abrir curl: {e}"))?;
    if !out.status.success() {
        return Err(format!(
            "GitHub no respondió: {}",
            String::from_utf8_lossy(&out.stderr).trim()
        ));
    }
    let json: serde_json::Value = serde_json::from_slice(&out.stdout)
        .map_err(|_| "GitHub respondió algo que no entiendo".to_string())?;
    pick_release(&json, engine.asset_suffix()).ok_or_else(|| {
        "no encontré el motor de llama.cpp con su huella en los lanzamientos recientes".to_string()
    })
}

/// Descarga `url` en `dest` y comprueba la huella. Retoma lo que haya bajado.
fn download(
    url: &str,
    dest: &Path,
    sha256: &str,
    size: u64,
    progress: &Progress,
    cancel: &AtomicBool,
) -> Result<(), String> {
    if let Some(dir) = dest.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let part = dest.with_extension("part");
    let have = fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
    // Si ya está completo, curl con -C - puede fallar con 416: se salta.
    if size == 0 || have < size {
        let mut child = Command::new(curl())
            .args([
                "-L",
                "--fail",
                "-sS",
                "--retry",
                "5",
                "--retry-delay",
                "3",
                "--connect-timeout",
                "30",
                "-H",
                "User-Agent: kaizu",
                "-C",
                "-",
                "-o",
            ])
            .arg(&part)
            .arg(url)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .no_window()
            .spawn()
            .map_err(|e| format!("no pude abrir curl: {e}"))?;
        let status = loop {
            if cancel.load(Ordering::SeqCst) {
                let _ = child.kill();
                let _ = child.wait();
                return Err(super::CANCELLED.into());
            }
            if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
                break status;
            }
            let now = fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
            progress.set_bytes(now);
            std::thread::sleep(Duration::from_millis(400));
        };
        if !status.success() {
            let mut msg = String::new();
            if let Some(mut err) = child.stderr.take() {
                let _ = io::Read::read_to_string(&mut err, &mut msg);
            }
            return Err(format!(
                "la descarga se cortó ({}). Vuelve a intentarlo y sigue donde quedó",
                msg.trim().chars().take(200).collect::<String>()
            ));
        }
    }
    progress.set_verifying();
    let got = hash_file(&part).map_err(|e| e.to_string())?;
    if !got.eq_ignore_ascii_case(sha256) {
        let _ = fs::remove_file(&part);
        return Err(format!(
            "la huella de {} no coincide; lo borré por seguridad",
            dest.file_name().unwrap_or_default().to_string_lossy()
        ));
    }
    fs::rename(&part, dest).map_err(|e| e.to_string())
}

/// Saca el zip en `dir` sin dejar que ninguna ruta salga de la carpeta.
fn extract(zip_path: &Path, dir: &Path) -> Result<(), String> {
    let file = fs::File::open(zip_path).map_err(|e| e.to_string())?;
    let mut archive = zip::ZipArchive::new(file).map_err(|e| e.to_string())?;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let Some(rel) = entry.enclosed_name() else {
            continue;
        };
        let out = dir.join(rel);
        if entry.is_dir() {
            fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            continue;
        }
        if let Some(parent) = out.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let mut f = fs::File::create(&out).map_err(|e| e.to_string())?;
        io::copy(&mut entry, &mut f).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn install_engine(
    paths: &Paths,
    engine: Engine,
    progress: &Progress,
    cancel: &AtomicBool,
) -> Result<(), String> {
    if server_exe(paths, engine).is_some() {
        return Ok(());
    }
    progress.begin(Step::Engine, "llama.cpp", engine.approx_bytes());
    let rel = find_release(engine)?;
    progress.begin(
        Step::Engine,
        &format!("llama.cpp {}", rel.tag),
        rel.size.max(1),
    );
    let zip = paths.root.join(&rel.name);
    download(&rel.url, &zip, &rel.sha256, rel.size, progress, cancel)?;
    let dest = paths.engine(engine);
    let tmp = dest.with_extension("tmp");
    let _ = fs::remove_dir_all(&tmp);
    fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    extract(&zip, &tmp)?;
    if find_file(&tmp, server_name(), 4).is_none() {
        let _ = fs::remove_dir_all(&tmp);
        return Err("el motor descargado no trae llama-server".into());
    }
    fs::write(tmp.join("VERSION.txt"), &rel.tag).map_err(|e| e.to_string())?;
    let _ = fs::remove_dir_all(&dest);
    fs::rename(&tmp, &dest).map_err(|e| e.to_string())?;
    let _ = fs::remove_file(&zip);
    Ok(())
}

fn install_model(
    paths: &Paths,
    step: Step,
    m: &ModelFile,
    progress: &Progress,
    cancel: &AtomicBool,
) -> Result<(), String> {
    if model_ready(paths, m) {
        return Ok(());
    }
    progress.begin(step, m.name, m.size_bytes);
    download(
        m.url,
        &paths.model(m),
        m.sha256,
        m.size_bytes,
        progress,
        cancel,
    )
}

/// Comprueba que la versión con tarjeta de verdad vea una tarjeta.
fn check_devices(paths: &Paths, plan: &Plan, progress: &Progress) -> Result<(), String> {
    if !plan.uses_gpu() {
        return Ok(());
    }
    progress.begin(Step::Devices, "", 1);
    let exe = server_exe(paths, plan.engine).ok_or("el motor no quedó instalado")?;
    let out = Command::new(&exe)
        .arg("--list-devices")
        .current_dir(exe.parent().unwrap_or(Path::new(".")))
        .stdin(Stdio::null())
        .no_window()
        .output()
        .map_err(|e| format!("no pude abrir el motor: {e}"))?;
    let text = String::from_utf8_lossy(&out.stdout);
    let devices = kaizu_core::ai::parse_devices(&text);
    log::info!("tarjetas que ve llama.cpp: {devices:?}");
    if devices.is_empty() {
        return Err(
            "el motor no ve tu tarjeta gráfica. Actualizar el controlador suele arreglarlo".into(),
        );
    }
    Ok(())
}

/// Todo el proceso, en orden. Lo que ya está se salta.
pub fn run(
    paths: &Paths,
    plan: &Plan,
    progress: &Progress,
    cancel: Arc<AtomicBool>,
) -> Result<(), String> {
    fs::create_dir_all(&paths.root).map_err(|e| e.to_string())?;
    install_engine(paths, plan.engine, progress, &cancel)?;
    check_devices(paths, plan, progress)?;
    install_model(paths, Step::Embed, &plan.embed, progress, &cancel)?;
    install_model(paths, Step::Chat, &plan.chat, progress, &cancel)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn elige_el_primer_lanzamiento_con_el_archivo_y_su_huella() {
        let sha = "a".repeat(64);
        let json = serde_json::json!([
            { "tag_name": "v1.2.0", "draft": false, "assets": [{ "name": "nightly-tag.txt" }] },
            // Una versión previa que no es una compilación numerada no se usa.
            { "tag_name": "v2.0.0-rc1", "prerelease": true, "assets": [
                { "name": "llama-rc-bin-win-cpu-x64.zip", "size": 1, "digest": format!("sha256:{sha}"),
                  "browser_download_url": "https://github.com/ggml-org/llama.cpp/releases/download/v2.0.0-rc1/llama-rc-bin-win-cpu-x64.zip" }
            ]},
            { "tag_name": "b2", "draft": true, "assets": [] },
            // Así publica llama.cpp sus compilaciones: como prerelease.
            { "tag_name": "b1", "draft": false, "prerelease": true, "assets": [
                { "name": "llama-b1-bin-win-vulkan-x64.zip", "size": 10,
                  "browser_download_url": "https://github.com/ggml-org/llama.cpp/releases/download/b1/llama-b1-bin-win-vulkan-x64.zip" },
                { "name": "llama-b1-bin-win-cpu-x64.zip", "size": 5, "digest": format!("sha256:{sha}"),
                  "browser_download_url": "https://github.com/ggml-org/llama.cpp/releases/download/b1/llama-b1-bin-win-cpu-x64.zip" }
            ]},
            { "tag_name": "b0", "draft": false, "prerelease": true, "assets": [
                { "name": "llama-b0-bin-win-vulkan-x64.zip", "size": 9, "digest": format!("sha256:{sha}"),
                  "browser_download_url": "https://github.com/ggml-org/llama.cpp/releases/download/b0/llama-b0-bin-win-vulkan-x64.zip" }
            ]}
        ]);
        let cpu = pick_release(&json, Engine::Cpu.asset_suffix()).unwrap();
        assert_eq!((cpu.tag.as_str(), cpu.size), ("b1", 5));
        // Sin huella no sirve: el de b1 se salta y se usa b0.
        let vk = pick_release(&json, Engine::Vulkan.asset_suffix()).unwrap();
        assert_eq!(vk.tag, "b0");
        assert_eq!(vk.sha256, sha);
    }

    #[test]
    fn no_acepta_descargas_de_otro_sitio() {
        let json = serde_json::json!([{ "tag_name": "b1", "assets": [{
            "name": "x-bin-win-cpu-x64.zip", "digest": format!("sha256:{}", "b".repeat(64)),
            "browser_download_url": "https://ejemplo.com/x-bin-win-cpu-x64.zip" }] }]);
        assert!(pick_release(&json, Engine::Cpu.asset_suffix()).is_none());
    }

    #[test]
    fn saca_el_zip_sin_salirse_de_la_carpeta() {
        let dir = tempfile::tempdir().unwrap();
        let zip_path = dir.path().join("m.zip");
        {
            let f = fs::File::create(&zip_path).unwrap();
            let mut w = zip::ZipWriter::new(f);
            let opts = zip::write::SimpleFileOptions::default();
            w.start_file("bin/llama-server.exe", opts).unwrap();
            io::Write::write_all(&mut w, b"x").unwrap();
            w.start_file("../fuera.txt", opts).unwrap();
            io::Write::write_all(&mut w, b"x").unwrap();
            w.finish().unwrap();
        }
        let out = dir.path().join("motor");
        fs::create_dir_all(&out).unwrap();
        extract(&zip_path, &out).unwrap();
        assert!(out.join("bin/llama-server.exe").is_file());
        assert!(!dir.path().join("fuera.txt").exists());
        assert!(find_file(&out, "llama-server.exe", 4).is_some());
    }
}
