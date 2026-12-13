// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::env;
use std::process;

fn main() {
    match tauri_app_lib::mcp::parse_cli_args(env::args().skip(1)) {
        Ok(cli) if cli.enabled => {
            if let Err(err) = tauri_app_lib::mcp::run_mcp_stdio(cli.workspace_override) {
                eprintln!("OpenIn MCP server error: {err}");
                process::exit(1);
            }
            return;
        }
        Err(err) => {
            eprintln!("Invalid CLI arguments: {err}");
            process::exit(2);
        }
        Ok(_) => {}
    }

    tauri_app_lib::run()
}
