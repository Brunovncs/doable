mod hardware;
mod local;
mod mcp;
mod tools;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // O updater traz o reqwest com rustls sem provedor de criptografia; sem isto, criar qualquer cliente HTTP quebra.
    let _ = rustls::crypto::ring::default_provider().install_default();
    tauri::Builder::default()
        .manage(local::LocalAi::new())
        .manage(mcp::McpHub::default())
        .setup(|app| {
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
            hardware::system_hardware,
            tools::run_native_tool,
            mcp::mcp_start,
            mcp::mcp_call,
            mcp::mcp_stop,
            mcp::mcp_running,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            // Os MCPs rodam como processos filhos: fecha todos junto com o app.
            if let tauri::RunEvent::Exit = event {
                use tauri::Manager;
                app.state::<mcp::McpHub>().stop_all_blocking();
            }
        });
}
