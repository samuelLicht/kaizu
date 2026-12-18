//! Memoria del equipo y de la tarjeta gráfica, para elegir el modelo.

use serde::Serialize;

/// La tarjeta con más memoria propia, si hay una que no sea de software.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Gpu {
    pub name: String,
    pub vram_bytes: u64,
}

pub fn ram_bytes() -> u64 {
    match sysinfo::System::new() {
        Ok(mut sys) => {
            sys.refresh_memory();
            sys.total_memory()
        }
        Err(err) => {
            log::warn!("no pude leer la memoria del equipo: {err}");
            0
        }
    }
}

/// Lee las tarjetas con DXGI. Una integrada reporta poca memoria propia
/// (unos cientos de MB), así que no alcanza para el perfil con tarjeta.
#[cfg(windows)]
pub fn best_gpu() -> Option<Gpu> {
    use windows::Win32::Graphics::Dxgi::{
        CreateDXGIFactory1, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE,
    };
    let factory: IDXGIFactory1 = unsafe { CreateDXGIFactory1() }.ok()?;
    let mut best: Option<Gpu> = None;
    let mut i = 0;
    while let Ok(adapter) = unsafe { factory.EnumAdapters1(i) } {
        i += 1;
        let Ok(desc) = (unsafe { adapter.GetDesc1() }) else {
            continue;
        };
        if desc.Flags & (DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32) != 0 {
            continue;
        }
        let vram = desc.DedicatedVideoMemory as u64;
        if best.as_ref().is_some_and(|b| b.vram_bytes >= vram) {
            continue;
        }
        let len = desc
            .Description
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(desc.Description.len());
        best = Some(Gpu {
            name: String::from_utf16_lossy(&desc.Description[..len])
                .trim()
                .to_string(),
            vram_bytes: vram,
        });
    }
    best
}

#[cfg(not(windows))]
pub fn best_gpu() -> Option<Gpu> {
    None
}
