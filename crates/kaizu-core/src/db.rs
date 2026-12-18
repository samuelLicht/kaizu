//! Base de datos local: un solo archivo SQLite con migraciones versionadas.

use std::path::Path;

pub use rusqlite::Connection;

use crate::{Error, Result};

/// Cada migración se aplica una sola vez y en orden.
const MIGRATIONS: &[(i64, &str)] = &[
    (1, include_str!("migrations/0001_inicial.sql")),
    (2, include_str!("migrations/0002_biblioteca.sql")),
    (3, include_str!("migrations/0003_titulos.sql")),
    (4, include_str!("migrations/0004_vectores.sql")),
    (5, include_str!("migrations/0005_conceptos.sql")),
    (6, include_str!("migrations/0006_tarjetas.sql")),
];

/// Versión más alta que conoce esta compilación.
pub fn latest_version() -> i64 {
    MIGRATIONS.last().map(|(v, _)| *v).unwrap_or(0)
}

/// Abre (o crea) la base en `path` y la deja al día.
pub fn open(path: &Path) -> Result<Connection> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let conn = Connection::open(path)?;
    prepare(conn)
}

/// Base en memoria, para pruebas.
pub fn open_in_memory() -> Result<Connection> {
    prepare(Connection::open_in_memory()?)
}

fn prepare(mut conn: Connection) -> Result<Connection> {
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    migrate(&mut conn)?;
    Ok(conn)
}

/// Versión actual del esquema guardado.
pub fn current_version(conn: &Connection) -> Result<i64> {
    Ok(conn.query_row(
        "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
        [],
        |r| r.get(0),
    )?)
}

fn migrate(conn: &mut Connection) -> Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            applied_at TEXT NOT NULL DEFAULT (datetime('now'))
        );",
    )?;
    let found = current_version(conn)?;
    let known = latest_version();
    if found > known {
        return Err(Error::SchemaTooNew { found, known });
    }
    for (version, sql) in MIGRATIONS.iter().filter(|(v, _)| *v > found) {
        let tx = conn.transaction()?;
        tx.execute_batch(sql)?;
        tx.execute(
            "INSERT INTO schema_migrations (version) VALUES (?1)",
            [version],
        )?;
        tx.commit()?;
        log::info!("esquema actualizado a la versión {version}");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crea_el_esquema_desde_cero() {
        let conn = open_in_memory().unwrap();
        assert_eq!(current_version(&conn).unwrap(), latest_version());
    }

    #[test]
    fn migrar_dos_veces_no_cambia_nada() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("kaizu.db");
        drop(open(&path).unwrap());
        let conn = open(&path).unwrap();
        assert_eq!(current_version(&conn).unwrap(), latest_version());
    }

    #[test]
    fn rechaza_una_base_mas_nueva() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("kaizu.db");
        {
            let conn = open(&path).unwrap();
            conn.execute("INSERT INTO schema_migrations (version) VALUES (999)", [])
                .unwrap();
        }
        assert!(matches!(
            open(&path),
            Err(Error::SchemaTooNew { found: 999, .. })
        ));
    }

    #[test]
    fn la_busqueda_por_palabras_encuentra_un_fragmento() {
        let conn = open_in_memory().unwrap();
        conn.execute_batch(
            "INSERT INTO documents (id, hash, kind, title, file_name)
                 VALUES (1, 'abc', 'pdf', 'Apuntes', 'abc.pdf');
             INSERT INTO chunks (id, document_id, ordinal, page_start, page_end, text)
                 VALUES (1, 1, 0, 87, 87, 'La tercera forma normal evita datos repetidos');",
        )
        .unwrap();
        let page: i64 = conn
            .query_row(
                "SELECT c.page_start FROM chunks_fts f JOIN chunks c ON c.id = f.rowid
                 WHERE chunks_fts MATCH 'normal' ORDER BY bm25(chunks_fts) LIMIT 1",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(page, 87);
    }

    #[test]
    fn borrar_un_documento_borra_sus_fragmentos() {
        let conn = open_in_memory().unwrap();
        conn.execute_batch(
            "INSERT INTO documents (id, hash, kind, title, file_name)
                 VALUES (1, 'abc', 'docx', 'Guía', 'abc.docx');
             INSERT INTO chunks (document_id, ordinal, text) VALUES (1, 0, 'hola');
             DELETE FROM documents WHERE id = 1;",
        )
        .unwrap();
        let n: i64 = conn
            .query_row("SELECT COUNT(*) FROM chunks", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 0);
        let n_fts: i64 = conn
            .query_row("SELECT COUNT(*) FROM chunks_fts", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n_fts, 0);
    }

    #[test]
    fn los_titulos_en_minuscula_pasan_a_mayuscula() {
        let conn = open_in_memory().unwrap();
        conn.execute_batch(
            "INSERT INTO documents (id, hash, kind, title, file_name) VALUES
                 (1, 'a', 'pdf', 'redes', 'a.pdf'),
                 (2, 'b', 'pdf', 'iPhone y redes', 'b.pdf'),
                 (3, 'c', 'pdf', '1984', 'c.pdf');",
        )
        .unwrap();
        conn.execute_batch(include_str!("migrations/0003_titulos.sql"))
            .unwrap();
        let titles: Vec<String> = conn
            .prepare("SELECT title FROM documents ORDER BY id")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .map(|t| t.unwrap())
            .collect();
        assert_eq!(titles, ["Redes", "iPhone y redes", "1984"]);
    }
}
