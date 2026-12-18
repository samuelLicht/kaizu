//! El motor de IA: dos llama-server en 127.0.0.1, uno para responder y otro
//! para los vectores. Cada uno con una clave al azar, para que otros
//! programas del equipo no puedan usarlo. Se apagan tras unos minutos sin uso.

use std::collections::hash_map::RandomState;
use std::fs;
use std::hash::{BuildHasher, Hasher};
use std::io::{BufRead, BufReader};
use std::net::TcpListener;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use kaizu_core::ai::Plan;
use serde_json::{json, Value};

use super::setup::Paths;
use super::NoWindow;

/// Lo más que se espera a que un modelo cargue.
const START_TIMEOUT: Duration = Duration::from_secs(240);

pub struct Server {
    child: Child,
    port: u16,
    key: String,
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Server {
    fn url(&self, path: &str) -> String {
        format!("http://127.0.0.1:{}{path}", self.port)
    }

    fn alive(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(None))
    }
}

pub struct Engines {
    pub chat: Server,
    pub embed: Server,
    pub last_used: Instant,
}

impl Engines {
    pub fn alive(&mut self) -> bool {
        self.chat.alive() && self.embed.alive()
    }
}

fn random_key() -> String {
    // RandomState se siembra con datos al azar del sistema en cada proceso.
    (0..4)
        .map(|i| {
            let mut h = RandomState::new().build_hasher();
            h.write_u64(i);
            format!("{:016x}", h.finish())
        })
        .collect()
}

fn free_port() -> Result<u16, String> {
    TcpListener::bind("127.0.0.1:0")
        .and_then(|l| l.local_addr())
        .map(|a| a.port())
        .map_err(|e| format!("no encontré un puerto libre: {e}"))
}

fn agent(timeout: Duration) -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(timeout))
        .http_status_as_error(false)
        .build()
        .into()
}

fn spawn(exe: &Path, args: Vec<String>, key: &str, log: &Path) -> Result<(Child, u16), String> {
    let port: u16 = args
        .iter()
        .position(|a| a == "--port")
        .and_then(|i| args.get(i + 1))
        .and_then(|p| p.parse().ok())
        .ok_or("falta el puerto")?;
    let out = fs::File::create(log).map_err(|e| e.to_string())?;
    let err = out.try_clone().map_err(|e| e.to_string())?;
    let child = Command::new(exe)
        .args(&args)
        .args(["--api-key", key])
        .current_dir(exe.parent().unwrap_or(Path::new(".")))
        .stdin(Stdio::null())
        .stdout(out)
        .stderr(err)
        .no_window()
        .spawn()
        .map_err(|e| format!("no pude abrir el motor: {e}"))?;
    Ok((child, port))
}

fn wait_ready(server: &mut Server, what: &str, log: &Path) -> Result<(), String> {
    let http = agent(Duration::from_secs(2));
    let started = Instant::now();
    while started.elapsed() < START_TIMEOUT {
        if !server.alive() {
            return Err(format!(
                "el motor de {what} se cerró al arrancar. Detalle en {}",
                log.display()
            ));
        }
        if let Ok(res) = http.get(&server.url("/health")).call() {
            if res.status() == 200 {
                return Ok(());
            }
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    Err(format!("el motor de {what} no respondió a tiempo"))
}

pub fn start(exe: &Path, plan: &Plan, paths: &Paths) -> Result<Engines, String> {
    fs::create_dir_all(paths.logs()).map_err(|e| e.to_string())?;
    let chat_model = paths.model(&plan.chat).to_string_lossy().into_owned();
    let embed_model = paths.model(&plan.embed).to_string_lossy().into_owned();

    let key = random_key();
    let embed_log = paths.logs().join("vectores.txt");
    let (child, port) = spawn(
        exe,
        plan.embed_args(&embed_model, free_port()?),
        &key,
        &embed_log,
    )?;
    let mut embed = Server { child, port, key };
    wait_ready(&mut embed, "vectores", &embed_log)?;

    let key = random_key();
    let chat_log = paths.logs().join("respuestas.txt");
    let (child, port) = spawn(
        exe,
        plan.chat_args(&chat_model, free_port()?),
        &key,
        &chat_log,
    )?;
    let mut chat = Server { child, port, key };
    wait_ready(&mut chat, "respuestas", &chat_log)?;

    Ok(Engines {
        chat,
        embed,
        last_used: Instant::now(),
    })
}

fn post(server: &Server, path: &str, body: &Value, timeout: Duration) -> Result<Value, String> {
    let mut res = agent(timeout)
        .post(&server.url(path))
        .header("Authorization", &format!("Bearer {}", server.key))
        .send_json(body)
        .map_err(|e| format!("el motor no respondió: {e}"))?;
    let status = res.status();
    let value: Value = res
        .body_mut()
        .read_json()
        .map_err(|e| format!("el motor respondió algo que no entiendo: {e}"))?;
    if status != 200 {
        return Err(format!(
            "el motor respondió {status}: {}",
            value["error"]["message"].as_str().unwrap_or("sin detalle")
        ));
    }
    Ok(value)
}

/// Vectores de varios textos, en el mismo orden.
pub fn embed(server: &Server, texts: &[String]) -> Result<Vec<Vec<f32>>, String> {
    let v = post(
        server,
        "/v1/embeddings",
        &json!({ "input": texts }),
        Duration::from_secs(120),
    )?;
    let mut data: Vec<(usize, Vec<f32>)> = v["data"]
        .as_array()
        .ok_or("el motor no devolvió vectores")?
        .iter()
        .map(|d| {
            let idx = d["index"].as_u64().unwrap_or(0) as usize;
            let vec = d["embedding"]
                .as_array()
                .map(|a| a.iter().map(|x| x.as_f64().unwrap_or(0.0) as f32).collect())
                .unwrap_or_default();
            (idx, vec)
        })
        .collect();
    if data.len() != texts.len() {
        return Err("el motor devolvió menos vectores de los pedidos".into());
    }
    data.sort_by_key(|d| d.0);
    Ok(data.into_iter().map(|d| d.1).collect())
}

/// Respuesta del modelo, letra por letra. `on_delta` recibe cada pedazo y
/// devuelve false para cortar.
pub fn chat_stream(
    server: &Server,
    system: &str,
    user: &str,
    mut on_delta: impl FnMut(&str) -> bool,
) -> Result<String, String> {
    let body = json!({
        "messages": [
            { "role": "system", "content": system },
            { "role": "user", "content": user }
        ],
        "temperature": 0,
        "max_tokens": 500,
        "stream": true,
        // Qwen3.5 piensa en voz alta por defecto; para responder no hace falta.
        "chat_template_kwargs": { "enable_thinking": false }
    });
    let res = agent(Duration::from_secs(300))
        .post(&server.url("/v1/chat/completions"))
        .header("Authorization", &format!("Bearer {}", server.key))
        .send_json(&body)
        .map_err(|e| format!("el motor no respondió: {e}"))?;
    if res.status() != 200 {
        return Err(format!("el motor respondió {}", res.status()));
    }
    let reader = BufReader::new(res.into_body().into_reader());
    let mut full = String::new();
    for line in reader.lines() {
        let line = line.map_err(|e| format!("se cortó la respuesta: {e}"))?;
        let Some(data) = line.strip_prefix("data: ") else {
            continue;
        };
        if data.trim() == "[DONE]" {
            break;
        }
        let Ok(v) = serde_json::from_str::<Value>(data) else {
            continue;
        };
        if let Some(delta) = v["choices"][0]["delta"]["content"].as_str() {
            full.push_str(delta);
            if !on_delta(delta) {
                break;
            }
        }
    }
    Ok(full)
}

/// Respuesta entera en JSON, obligada por el esquema (decisión 022).
pub fn chat_json(
    server: &Server,
    system: &str,
    user: &str,
    schema: &Value,
    max_tokens: u32,
) -> Result<String, String> {
    let body = json!({
        "messages": [
            { "role": "system", "content": system },
            { "role": "user", "content": user }
        ],
        "temperature": 0,
        "max_tokens": max_tokens,
        "response_format": {
            "type": "json_schema",
            "json_schema": { "name": "salida", "schema": schema }
        },
        "chat_template_kwargs": { "enable_thinking": false }
    });
    let v = post(
        server,
        "/v1/chat/completions",
        &body,
        Duration::from_secs(600),
    )?;
    v["choices"][0]["message"]["content"]
        .as_str()
        .map(str::to_string)
        .ok_or_else(|| "el motor no devolvió texto".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use kaizu_core::ai::{Engine, CHAT_2B, EMBED};

    /// Prueba contra un llama-server de verdad. Se corre a mano:
    /// KAIZU_LLAMA=/ruta/llama-server KAIZU_MODELOS=/ruta/modelos cargo test -- --ignored
    #[test]
    #[ignore]
    fn responde_y_calcula_vectores_con_el_motor_real() {
        let exe = std::path::PathBuf::from(std::env::var("KAIZU_LLAMA").expect("KAIZU_LLAMA"));
        let models = std::env::var("KAIZU_MODELOS").expect("KAIZU_MODELOS");
        let root = tempfile::tempdir().unwrap();
        let paths = Paths {
            root: root.path().to_path_buf(),
        };
        fs::create_dir_all(paths.models()).unwrap();
        for m in [&CHAT_2B, &EMBED] {
            let from = std::path::Path::new(&models).join(m.file);
            fs::hard_link(&from, paths.model(m)).unwrap();
        }
        let plan = Plan {
            engine: Engine::Cpu,
            chat: CHAT_2B,
            embed: EMBED,
            context: 4096,
        };
        let engines = start(&exe, &plan, &paths).expect("arranca");

        let v = embed(&engines.embed, &["hola".into(), "el gato duerme".into()]).unwrap();
        assert_eq!(v.len(), 2);
        assert_eq!(v[0].len(), kaizu_core::ai::EMBED_DIM);

        // Sin la clave, el motor no responde.
        let res = agent(Duration::from_secs(10))
            .post(&engines.embed.url("/v1/embeddings"))
            .send_json(json!({"input": ["x"]}))
            .unwrap();
        assert_eq!(res.status(), 401);

        let mut pieces = 0;
        let full = chat_stream(
            &engines.chat,
            "Responde en una frase corta en español.",
            "¿De qué color es el cielo de día?",
            |_| {
                pieces += 1;
                true
            },
        )
        .unwrap();
        assert!(pieces > 1, "llegó en un solo pedazo: {full}");
        assert!(!full.trim().is_empty());
        println!("respuesta: {full}");

        // Con fragmentos, cita con [n]; sin la respuesta, dice que no la encuentra.
        use kaizu_core::ask;
        let source = |n, title: &str, text: &str| ask::Source {
            n,
            chunk_id: n as i64,
            document_id: 1,
            document_title: title.into(),
            page: Some(n as u32),
            block: None,
            section: None,
            text: text.into(),
        };
        let sources = vec![
            source(
                1,
                "Redes",
                "El protocolo TCP usa un saludo de tres pasos: SYN, SYN-ACK y ACK.",
            ),
            source(
                2,
                "Redes",
                "UDP no establece conexión y no garantiza la entrega.",
            ),
        ];
        let system = ask::system_prompt();
        let user = ask::user_prompt("¿Cómo empieza una conexión TCP?", &sources);
        let answer = chat_stream(&engines.chat, &system, &user, |_| true).unwrap();
        println!("con citas: {answer}");
        let (cited, removed) = ask::citations(&answer, sources.len());
        assert!(cited.contains(&1), "no citó el fragmento 1: {answer}");
        assert_eq!(removed, 0);

        let user = ask::user_prompt("¿Quién ganó el mundial de 1998?", &sources);
        let answer = chat_stream(&engines.chat, &system, &user, |_| true).unwrap();
        println!("sin respuesta: {answer}");
        assert!(ask::is_not_found(&answer), "inventó: {answer}");

        // Propuesta de conceptos con la gramática del esquema.
        use kaizu_core::concepts::{self, Fragment, Part};
        let part = Part {
            index: 0,
            section_id: None,
            title: "Capítulo 1. Protocolos".into(),
            fragments: sources
                .iter()
                .map(|s| Fragment {
                    n: s.n,
                    chunk_id: s.chunk_id,
                    page: s.page,
                    text: s.text.clone(),
                })
                .collect(),
        };
        let raw = chat_json(
            &engines.chat,
            &concepts::system_prompt(4),
            &concepts::user_prompt("Redes", &part),
            &concepts::schema(&part, 4),
            1400,
        )
        .unwrap();
        println!("conceptos: {raw}");
        let out = concepts::validate(&raw, &part, 4).expect("salida válida");
        assert!(!out.concepts.is_empty());
        assert!(!out.summary.is_empty());

        // Tarjetas para los conceptos propuestos.
        use kaizu_core::cards::{self, Target};
        let batch: Vec<Target> = out
            .concepts
            .iter()
            .take(cards::MAX_CONCEPTS_PER_BATCH)
            .enumerate()
            .map(|(i, c)| Target {
                n: i + 1,
                concept_id: i as i64 + 1,
                name: c.name.clone(),
                summary: c.summary.clone(),
                support: part
                    .fragments
                    .iter()
                    .filter(|f| c.chunk_ids.contains(&f.chunk_id))
                    .map(|f| f.text.clone())
                    .collect::<Vec<_>>()
                    .join("\n"),
            })
            .collect();
        let raw = chat_json(
            &engines.chat,
            &cards::system_prompt(),
            &cards::user_prompt("Redes", &batch),
            &cards::schema(&batch),
            1600,
        )
        .unwrap();
        println!("tarjetas: {raw}");
        let proposed = cards::validate(&raw, &batch).expect("salida válida");
        assert!(!proposed.is_empty());
    }
}
