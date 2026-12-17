//! Núcleo de Kaizu: todo lo que no depende de la ventana.

pub mod chunk;
pub mod db;
pub mod docx;
pub mod error;
pub mod extract;
pub mod library;
pub mod pdf;
pub mod profile;
pub mod search;

pub use error::{Error, Result};
