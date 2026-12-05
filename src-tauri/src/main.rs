// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Os MCPs embutidos: quem abre o OpenDoo assim (o próprio app ou um agente) liga os pipes, então o stdio funciona
    // mesmo sem console.
    let args: Vec<String> = std::env::args().skip(1).collect();
    // Antes do `--mcp`: os argumentos do pacote vêm depois e podem ter qualquer nome.
    if args.first().is_some_and(|a| a == "--npx") {
        std::process::exit(app_lib::run_npx(&args[1..]));
    }
    if let Some(at) = args.iter().position(|a| a == "--mcp") {
        let group = args.get(at + 1).map(String::as_str).unwrap_or_default();
        let read_only = args.iter().any(|a| a == "--read-only");
        let lang = args.iter().position(|a| a == "--lang").and_then(|i| args.get(i + 1)).map(String::as_str);
        std::process::exit(app_lib::serve_mcp(group, read_only, lang));
    }
    app_lib::run();
}
