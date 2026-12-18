-- Conceptos (fase 3). Cada documento es un planeta y sus conceptos aprobados
-- son estrellas, así que el concepto cuelga del documento y de su capítulo.
-- Las tablas de materias y módulos de la primera versión nunca se usaron:
-- se quitan, junto con las de tarjetas, que vuelven con su forma final en la
-- fase 4. Todas estaban vacías.

DROP TABLE IF EXISTS reviews;
DROP TABLE IF EXISTS cards;
DROP TABLE IF EXISTS concept_sources;
DROP TABLE IF EXISTS concepts;
DROP TABLE IF EXISTS modules;
DROP TABLE IF EXISTS disciplines;
DELETE FROM proposals;
DELETE FROM layout WHERE body_kind IN ('discipline', 'module');

CREATE TABLE concepts (
    id          INTEGER PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    section_id  INTEGER REFERENCES sections(id) ON DELETE SET NULL,
    chapter     TEXT NOT NULL DEFAULT '',
    name        TEXT NOT NULL,
    summary     TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (document_id, name)
);
CREATE INDEX concepts_document ON concepts(document_id);

CREATE TABLE concept_sources (
    concept_id INTEGER NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
    chunk_id   INTEGER NOT NULL REFERENCES chunks(id) ON DELETE CASCADE,
    PRIMARY KEY (concept_id, chunk_id)
);

-- Avance de la propuesta de conceptos de cada documento, por partes, para
-- seguir donde quedó si se cierra Kaizu.
CREATE TABLE concept_jobs (
    document_id INTEGER PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
    status      TEXT NOT NULL DEFAULT 'queued'
                CHECK (status IN ('queued', 'running', 'done', 'failed')),
    next_part   INTEGER NOT NULL DEFAULT 0,
    total_parts INTEGER NOT NULL DEFAULT 0,
    error       TEXT,
    updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Resumen corto de cada parte del documento, escrito por la IA junto con
-- los conceptos.
CREATE TABLE part_summaries (
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    part        INTEGER NOT NULL,
    title       TEXT NOT NULL,
    summary     TEXT NOT NULL,
    page_start  INTEGER,
    page_end    INTEGER,
    PRIMARY KEY (document_id, part)
);
