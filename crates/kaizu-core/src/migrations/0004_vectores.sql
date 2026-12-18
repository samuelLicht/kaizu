-- Vectores de los fragmentos para buscar por significado (fase 2).
-- Cada vector se guarda como f32 en little-endian. Se borran solos con el
-- fragmento. `model` permite rehacerlos si algún día cambia el modelo.

CREATE TABLE chunk_vectors (
    chunk_id INTEGER PRIMARY KEY REFERENCES chunks(id) ON DELETE CASCADE,
    model    TEXT NOT NULL,
    vector   BLOB NOT NULL
);
