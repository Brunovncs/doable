#[macro_use]
mod i18n;
mod agent_install;
mod agents;
mod cloud;
mod hardware;
mod jsonrpc;
mod legacy;
mod local;
mod mcp;
mod opendoo_mcp;
mod process;
mod redact;
mod tools;

/// `opendoo --mcp <grupo> [--read-only]`: o OpenDoo vira um servidor MCP por stdio, sem abrir janela (opendoo_mcp.rs).
pub fn serve_mcp(group: &str, read_only: bool, lang: Option<&str>) -> i32 {
    if let Some(lang) = lang {
        i18n::set(lang);
    }
    opendoo_mcp::serve(group, read_only)
}

/// `opendoo --npx -y <pacote> [args]`: como os agentes rodam um MCP de pacote no Windows, sem passar pelo `cmd /c`
/// (mcp.rs).
pub fn run_npx(args: &[String]) -> i32 {
    mcp::run_npx(args)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // O updater traz o reqwest com rustls sem provedor de criptografia; sem isto, criar qualquer cliente HTTP quebra.
    let _ = rustls::crypto::ring::default_provider().install_default();
    legacy::move_data_dirs();
    tauri::Builder::default()
        .manage(local::LocalAi::new())
        .manage(cloud::CloudAi::new())
        .manage(mcp::McpHub::default())
        .manage(agents::AgentHub::default())
        .manage(agent_install::Installs::default())
        .setup(|app| {
            agent_install::init(app.handle());
            #[cfg(desktop)]
            {
                app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
                app.handle().plugin(tauri_plugin_process::init())?;
            }
            if cfg!(debug_assertions) {
                app.handle().plugin(tauri_plugin_log::Builder::default().level(log::LevelFilter::Info).build())?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            local::local_probe,
            local::local_load,
            local::local_unload,
            local::local_download,
            local::local_download_status,
            local::local_chat,
            local::local_cancel,
            cloud::cloud_key_save,
            cloud::cloud_key_info,
            cloud::cloud_key_delete,
            cloud::openrouter_sign_in,
            cloud::openrouter_sign_in_cancel,
            cloud::openrouter_credits,
            cloud::cloud_models,
            cloud::cloud_chat,
            hardware::system_hardware,
            i18n::set_language,
            i18n::installer_language,
            mcp::mcp_start,
            mcp::mcp_call,
            mcp::mcp_stop,
            mcp::mcp_running,
            agents::agents_scan,
            agents::agent_status,
            agents::agent_sign_in,
            agents::agent_sign_in_cancel,
            agents::agent_usage,
            agents::agent_run,
            agents::agent_permission,
            agents::agent_cancel,
            agents::open_link,
            agent_install::agent_install,
            agent_install::agent_install_cancel,
            agent_install::agent_uninstall,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            // Os MCPs rodam como processos filhos: fecha todos junto com o app. Os dos agentes ficam com a execução
            // que os abriu, e o job de cada um (process.rs) os encerra quando o OpenDoo acaba.
            if let tauri::RunEvent::Exit = event {
                use tauri::Manager;
                app.state::<mcp::McpHub>().stop_all_blocking();
            }
        });
}
