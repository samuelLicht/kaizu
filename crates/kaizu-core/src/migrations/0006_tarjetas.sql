-- Tarjetas de repaso (fase 4). El calendario lo calcula FSRS en la interfaz
-- (ts-fsrs); aquí se guarda el estado de cada tarjeta y el historial.

CREATE TABLE cards (
    id             INTEGER PRIMARY KEY,
    concept_id     INTEGER NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
    front          TEXT NOT NULL,
    back           TEXT NOT NULL,
    -- 0 nueva, 1 aprendiendo, 2 repaso, 3 reaprendiendo
    state          INTEGER NOT NULL DEFAULT 0 CHECK (state BETWEEN 0 AND 3),
    due            TEXT NOT NULL,              -- ISO 8601 en UTC
    stability      REAL NOT NULL DEFAULT 0,
    difficulty     REAL NOT NULL DEFAULT 0,
    elapsed_days   INTEGER NOT NULL DEFAULT 0,
    scheduled_days INTEGER NOT NULL DEFAULT 0,
    learning_steps INTEGER NOT NULL DEFAULT 0,
    reps           INTEGER NOT NULL DEFAULT 0,
    lapses         INTEGER NOT NULL DEFAULT 0,
    last_review    TEXT,
    created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX cards_concept ON cards(concept_id);
CREATE INDEX cards_due ON cards(due);

CREATE TABLE reviews (
    id             INTEGER PRIMARY KEY,
    card_id        INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    rating         INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 4),
    state_before   INTEGER NOT NULL,
    scheduled_days INTEGER NOT NULL,
    reviewed_at    TEXT NOT NULL
);
CREATE INDEX reviews_card ON reviews(card_id);

-- Avance de la propuesta de tarjetas de cada documento, por tandas de
-- conceptos.
CREATE TABLE card_jobs (
    document_id INTEGER PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
    status      TEXT NOT NULL DEFAULT 'queued'
                CHECK (status IN ('queued', 'running', 'done', 'failed')),
    next_part   INTEGER NOT NULL DEFAULT 0,
    total_parts INTEGER NOT NULL DEFAULT 0,
    error       TEXT,
    updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
