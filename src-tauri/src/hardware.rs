//! O que este computador aguenta, para recomendar modelos locais.
//!
//! A memória de vídeo vem do DXGI: o WMI (`AdapterRAM`) é um campo de 32 bits e mostra 4 GB numa placa de 12 GB.

use serde::Serialize;
use sysinfo::System;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Gpu {
    pub name: String,
    pub vram_bytes: u64,
    pub shared_bytes: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hardware {
    pub os: String,
    pub cpu: String,
    pub threads: usize,
    pub ram_total: u64,
    pub ram_available: u64,
    pub gpus: Vec<Gpu>,
}

#[cfg(windows)]
fn gpus() -> Vec<Gpu> {
    use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE, IDXGIFactory1};
    let mut out: Vec<Gpu> = vec![];
    unsafe {
        let Ok(factory) = CreateDXGIFactory1::<IDXGIFactory1>() else { return out };
        let mut i = 0;
        while let Ok(adapter) = factory.EnumAdapters1(i) {
            i += 1;
            let Ok(desc) = adapter.GetDesc1() else { continue };
            if desc.Flags & (DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32) != 0 {
                continue;
            }
            let end = desc.Description.iter().position(|&c| c == 0).unwrap_or(desc.Description.len());
            let name = String::from_utf16_lossy(&desc.Description[..end]).trim().to_owned();
            if out.iter().any(|g| g.name == name) {
                continue;
            }
            out.push(Gpu { name, vram_bytes: desc.DedicatedVideoMemory as u64, shared_bytes: desc.SharedSystemMemory as u64 });
        }
    }
    out.sort_by_key(|g| std::cmp::Reverse(g.vram_bytes));
    out
}

#[cfg(not(windows))]
fn gpus() -> Vec<Gpu> {
    vec![]
}

pub fn read() -> Result<Hardware, String> {
    let mut sys = System::new().map_err(|e| e.to_string())?;
    sys.refresh_memory();
    sys.refresh_cpu_all();
    Ok(Hardware {
        os: System::long_os_version().unwrap_or_default(),
        cpu: sys.cpus().first().map(|c| c.brand().trim().to_owned()).unwrap_or_default(),
        threads: sys.cpus().len(),
        ram_total: sys.total_memory(),
        ram_available: sys.available_memory(),
        gpus: gpus(),
    })
}

#[tauri::command]
pub async fn system_hardware() -> Result<Hardware, String> {
    tauri::async_runtime::spawn_blocking(read).await.map_err(|e| e.to_string())?
}
