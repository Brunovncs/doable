const COMMANDS: &[&str] = &[
    "local_probe",
    "local_load",
    "local_unload",
    "local_download",
    "local_download_status",
    "local_chat",
    "local_cancel",
    "cloud_key_save",
    "cloud_key_info",
    "cloud_key_delete",
    "openrouter_sign_in",
    "openrouter_sign_in_cancel",
    "openrouter_credits",
    "cloud_models",
    "cloud_chat",
    "system_hardware",
    "mcp_start",
    "mcp_call",
    "mcp_stop",
    "mcp_running",
    "agents_scan",
    "agent_status",
    "agent_usage",
    "agent_sign_in",
    "agent_sign_in_cancel",
    "agent_run",
    "agent_permission",
    "agent_cancel",
    "agent_install",
    "agent_install_cancel",
    "agent_uninstall",
    "open_link",
];

fn main() {
    // Cada comando precisa de permissão explícita em capabilities/default.json.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(COMMANDS))).expect("failed to run tauri-build");
}
