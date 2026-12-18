//! Qué IA local corre en cada equipo: el motor, los modelos y cómo arrancarlos.
//!
//! Los modelos y sus huellas SHA-256 son los mismos que se probaron en las
//! pruebas de concepto 1, 4 y 5 en el equipo de referencia (decisiones 003, 025
//! y 026). Kaizu no deja usar un archivo cuya huella no coincida.

use serde::Serialize;

use crate::profile::Hardware;

const GIB: u64 = 1024 * 1024 * 1024;

/// Un archivo de modelo GGUF que se descarga de Hugging Face, sin cuenta.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelFile {
    /// Clave corta para la interfaz y los registros.
    pub key: &'static str,
    /// Nombre legible.
    pub name: &'static str,
    pub file: &'static str,
    pub url: &'static str,
    pub sha256: &'static str,
    pub size_bytes: u64,
}

pub const CHAT_9B: ModelFile = ModelFile {
    key: "qwen3.5-9b",
    name: "Qwen3.5 9B",
    file: "Qwen3.5-9B-Q4_K_M.gguf",
    url: "https://huggingface.co/unsloth/Qwen3.5-9B-GGUF/resolve/main/Qwen3.5-9B-Q4_K_M.gguf",
    sha256: "03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8",
    size_bytes: 5_680_522_464,
};

pub const CHAT_4B: ModelFile = ModelFile {
    key: "qwen3.5-4b",
    name: "Qwen3.5 4B",
    file: "Qwen3.5-4B-Q4_K_M.gguf",
    url: "https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/main/Qwen3.5-4B-Q4_K_M.gguf",
    sha256: "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4",
    size_bytes: 2_740_937_888,
};

pub const CHAT_2B: ModelFile = ModelFile {
    key: "qwen3.5-2b",
    name: "Qwen3.5 2B",
    file: "Qwen3.5-2B-Q4_K_M.gguf",
    url: "https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/main/Qwen3.5-2B-Q4_K_M.gguf",
    sha256: "aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223",
    size_bytes: 1_280_835_840,
};

pub const EMBED: ModelFile = ModelFile {
    key: "qwen3-embedding-0.6b",
    name: "Qwen3 Embedding 0.6B",
    file: "Qwen3-Embedding-0.6B-Q8_0.gguf",
    url: "https://huggingface.co/Qwen/Qwen3-Embedding-0.6B-GGUF/resolve/main/Qwen3-Embedding-0.6B-Q8_0.gguf",
    sha256: "06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439",
    size_bytes: 639_150_592,
};

/// Dimensiones de los vectores de Qwen3-Embedding-0.6B.
pub const EMBED_DIM: usize = 1024;

/// Versión de llama.cpp que se descarga de sus lanzamientos en GitHub.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Engine {
    /// Usa la tarjeta gráfica (NVIDIA, AMD o Intel).
    Vulkan,
    /// Solo el procesador.
    Cpu,
}

impl Engine {
    /// Final del nombre del archivo en los lanzamientos de llama.cpp.
    pub fn asset_suffix(self) -> &'static str {
        match self {
            Engine::Vulkan => "bin-win-vulkan-x64.zip",
            Engine::Cpu => "bin-win-cpu-x64.zip",
        }
    }

    pub fn folder(self) -> &'static str {
        match self {
            Engine::Vulkan => "llama-vulkan",
            Engine::Cpu => "llama-cpu",
        }
    }

    /// Tamaño aproximado del motor comprimido, solo para avisar antes de descargar.
    pub fn approx_bytes(self) -> u64 {
        match self {
            Engine::Vulkan => 60 * 1024 * 1024,
            Engine::Cpu => 30 * 1024 * 1024,
        }
    }
}

/// Lo que Kaizu va a usar en este equipo.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub engine: Engine,
    pub chat: ModelFile,
    pub embed: ModelFile,
    /// Tamaño del contexto del modelo de respuestas, en tokens.
    pub context: u32,
}

impl Plan {
    /// Lo que pesa la descarga completa, para pedir permiso con el número real.
    pub fn download_bytes(&self) -> u64 {
        self.engine.approx_bytes() + self.chat.size_bytes + self.embed.size_bytes
    }

    pub fn uses_gpu(&self) -> bool {
        self.engine == Engine::Vulkan
    }

    /// Argumentos de llama-server para el modelo de respuestas.
    pub fn chat_args(&self, model: &str, port: u16) -> Vec<String> {
        let mut args = vec![
            "-m".into(),
            model.into(),
            "--host".into(),
            "127.0.0.1".into(),
            "--port".into(),
            port.to_string(),
            "-c".into(),
            self.context.to_string(),
            "--no-webui".into(),
        ];
        args.extend(gpu_args(self.uses_gpu()));
        args
    }

    /// Argumentos de llama-server para el modelo de vectores (los de la prueba 1b).
    pub fn embed_args(&self, model: &str, port: u16) -> Vec<String> {
        let mut args = vec![
            "-m".into(),
            model.into(),
            "--host".into(),
            "127.0.0.1".into(),
            "--port".into(),
            port.to_string(),
            "--embedding".into(),
            "--pooling".into(),
            "last".into(),
            "-c".into(),
            "8192".into(),
            "-b".into(),
            "8192".into(),
            "-ub".into(),
            "8192".into(),
            "--no-webui".into(),
        ];
        args.extend(gpu_args(self.uses_gpu()));
        args
    }
}

fn gpu_args(gpu: bool) -> [String; 2] {
    ["-ngl".into(), if gpu { "99" } else { "0" }.into()]
}

/// Decisión 026: 9B con tarjeta de 8 GB o más, 4B con una tarjeta de 4 a 8 GB
/// y 2B solo con el procesador. Una tarjeta integrada no cuenta.
pub fn plan(hw: Hardware) -> Plan {
    let vram = hw.vram_bytes.unwrap_or(0);
    let embed = EMBED;
    if vram >= 8 * GIB {
        Plan {
            engine: Engine::Vulkan,
            chat: CHAT_9B,
            embed,
            context: 8192,
        }
    } else if vram >= 4 * GIB {
        Plan {
            engine: Engine::Vulkan,
            chat: CHAT_4B,
            embed,
            context: 8192,
        }
    } else {
        Plan {
            engine: Engine::Cpu,
            chat: CHAT_2B,
            embed,
            context: 4096,
        }
    }
}

/// Una tarjeta que llama.cpp ve, leída de `llama-server --list-devices`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    pub id: String,
    pub name: String,
    pub total_mib: u64,
    pub free_mib: u64,
}

/// Lee la salida de `--list-devices`, que tiene líneas como
/// `  Vulkan0: NVIDIA GeForce RTX 4070 SUPER (12282 MiB, 11000 MiB free)`.
pub fn parse_devices(output: &str) -> Vec<Device> {
    output
        .lines()
        .filter_map(|line| {
            let line = line.trim();
            let (id, rest) = line.split_once(": ")?;
            if id.contains(' ') || !rest.ends_with(" MiB free)") {
                return None;
            }
            let open = rest.rfind(" (")?;
            let name = rest[..open].trim().to_string();
            let inner = rest[open + 2..].strip_suffix(" MiB free)")?;
            let (total, free) = inner.split_once(" MiB, ")?;
            Some(Device {
                id: id.to_string(),
                name,
                total_mib: total.trim().parse().ok()?,
                free_mib: free.trim().parse().ok()?,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hw(ram_gib: u64, vram_gib: Option<u64>) -> Hardware {
        Hardware {
            ram_bytes: ram_gib * GIB,
            vram_bytes: vram_gib.map(|v| v * GIB),
        }
    }

    #[test]
    fn el_equipo_de_referencia_usa_9b_en_la_tarjeta() {
        let p = plan(hw(32, Some(12)));
        assert_eq!(p.chat, CHAT_9B);
        assert_eq!(p.engine, Engine::Vulkan);
        assert!(p.chat_args("m.gguf", 8090).contains(&"99".to_string()));
    }

    #[test]
    fn una_tarjeta_de_6_gb_usa_4b_y_sin_tarjeta_2b() {
        assert_eq!(plan(hw(16, Some(6))).chat, CHAT_4B);
        let cpu = plan(hw(16, None));
        assert_eq!(cpu.chat, CHAT_2B);
        assert_eq!(cpu.engine, Engine::Cpu);
        // Una integrada con 512 MB no alcanza.
        assert_eq!(plan(hw(8, Some(0))).engine, Engine::Cpu);
    }

    #[test]
    fn la_descarga_suma_motor_y_modelos() {
        let p = plan(hw(32, Some(12)));
        assert_eq!(
            p.download_bytes(),
            Engine::Vulkan.approx_bytes() + CHAT_9B.size_bytes + EMBED.size_bytes
        );
    }

    #[test]
    fn lee_las_tarjetas_de_llama_server() {
        let out = "load_backend: loaded Vulkan backend\nAvailable devices:\n  Vulkan0: NVIDIA GeForce RTX 4070 SUPER (12282 MiB, 11203 MiB free)\n  Vulkan1: AMD Radeon(TM) Graphics (512 MiB, 400 MiB free)\n";
        let d = parse_devices(out);
        assert_eq!(d.len(), 2);
        assert_eq!(d[0].name, "NVIDIA GeForce RTX 4070 SUPER");
        assert_eq!(d[0].total_mib, 12282);
        assert_eq!(d[1].name, "AMD Radeon(TM) Graphics");
        assert!(parse_devices("Available devices:\n  (none)\n").is_empty());
    }

    #[test]
    fn las_huellas_tienen_64_cifras() {
        for m in [CHAT_9B, CHAT_4B, CHAT_2B, EMBED] {
            assert_eq!(m.sha256.len(), 64);
            assert!(m.sha256.chars().all(|c| c.is_ascii_hexdigit()));
            assert!(m.url.starts_with("https://huggingface.co/"));
            assert!(m.url.ends_with(m.file));
        }
    }
}
