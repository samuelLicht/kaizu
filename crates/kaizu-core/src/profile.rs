//! Perfil del equipo: decide cuánta IA y cuánto 3D puede pedirse sin trabar la máquina.
//!
//! Los umbrales son los del plan; los modelos concretos de cada perfil se fijan
//! con la prueba de concepto del motor de IA.

use serde::{Deserialize, Serialize};

const GIB: u64 = 1024 * 1024 * 1024;

/// Lo que se sabe del equipo.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Hardware {
    /// Memoria RAM total, en bytes.
    pub ram_bytes: u64,
    /// Memoria de la tarjeta gráfica dedicada más grande, si hay.
    pub vram_bytes: Option<u64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Tier {
    /// GPU con 8 GB o más.
    Alto,
    /// GPU de 4 a 8 GB, o 16 GB de RAM.
    Medio,
    /// Lo demás: IA pequeña y universo en 2D.
    Liviano,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RenderMode {
    Universo3d,
    Universo2d,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Profile {
    pub tier: Tier,
    pub render: RenderMode,
}

pub fn classify(hw: Hardware) -> Profile {
    let vram = hw.vram_bytes.unwrap_or(0);
    let tier = if vram >= 8 * GIB {
        Tier::Alto
    } else if vram >= 4 * GIB || hw.ram_bytes >= 16 * GIB {
        Tier::Medio
    } else {
        Tier::Liviano
    };
    let render = if tier == Tier::Liviano && vram == 0 {
        RenderMode::Universo2d
    } else {
        RenderMode::Universo3d
    };
    Profile { tier, render }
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
    fn pc_con_rtx_4070_super_es_alto() {
        let p = classify(hw(32, Some(12)));
        assert_eq!(p.tier, Tier::Alto);
        assert_eq!(p.render, RenderMode::Universo3d);
    }

    #[test]
    fn gpu_de_6_gb_es_medio() {
        assert_eq!(classify(hw(16, Some(6))).tier, Tier::Medio);
    }

    #[test]
    fn dieciseis_gb_sin_gpu_es_medio() {
        assert_eq!(classify(hw(16, None)).tier, Tier::Medio);
    }

    #[test]
    fn laptop_de_8_gb_sin_gpu_va_en_2d() {
        let p = classify(hw(8, None));
        assert_eq!(p.tier, Tier::Liviano);
        assert_eq!(p.render, RenderMode::Universo2d);
    }

    #[test]
    fn gpu_pequena_con_poca_ram_mantiene_3d() {
        let p = classify(hw(8, Some(2)));
        assert_eq!(p.tier, Tier::Liviano);
        assert_eq!(p.render, RenderMode::Universo3d);
    }
}
