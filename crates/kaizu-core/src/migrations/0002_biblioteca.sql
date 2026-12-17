-- Biblioteca: el texto de cada documento en bloques (títulos, párrafos,
-- viñetas, celdas) para leerlo y para ubicar lo que encuentra la búsqueda.

ALTER TABLE documents ADD COLUMN original_name TEXT NOT NULL DEFAULT '';
ALTER TABLE documents ADD COLUMN size_bytes INTEGER NOT NULL DEFAULT 0;
-- Páginas de un PDF sin texto: escaneadas o solo imagen.
ALTER TABLE documents ADD COLUMN empty_pages INTEGER NOT NULL DEFAULT 0;

CREATE TABLE blocks (
    id          INTEGER PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    ordinal     INTEGER NOT NULL,
    kind        TEXT NOT NULL CHECK (kind IN ('heading', 'paragraph', 'list', 'cell')),
    level       INTEGER,
    page        INTEGER,
    text        TEXT NOT NULL
);
CREATE INDEX blocks_document ON blocks(document_id, ordinal);

ALTER TABLE sections ADD COLUMN block_start INTEGER;
ALTER TABLE chunks ADD COLUMN block_start INTEGER;
ALTER TABLE chunks ADD COLUMN block_end INTEGER;
