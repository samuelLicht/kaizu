use thiserror::Error;

#[derive(Debug, Error)]
pub enum Error {
    #[error("base de datos: {0}")]
    Db(#[from] rusqlite::Error),
    #[error("archivo: {0}")]
    Io(#[from] std::io::Error),
    #[error("la base de datos es de una versión más nueva de Kaizu ({found}); esta versión conoce hasta la {known}")]
    SchemaTooNew { found: i64, known: i64 },
    #[error("{0}")]
    Invalid(String),
}

pub type Result<T> = std::result::Result<T, Error>;
