const COMMANDS: &[&str] = &[
    "local_probe",
    "local_load",
    "local_unload",
    "local_download",
    "local_download_status",
    "local_chat",
    "local_cancel",
    "system_hardware",
    "run_native_tool",
    "mcp_start",
    "mcp_call",
    "mcp_stop",
    "mcp_running",
];

fn main() {
    // Cada comando precisa de permissão explícita em capabilities/default.json.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(COMMANDS))).expect("failed to run tauri-build");
}
