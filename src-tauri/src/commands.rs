use mavlink::dialects::ardupilotmega::MavCmd;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};

use crate::mavlink_manager::{
    arducopter_mode_id, enumerate_serial_ports, CommandAckResult, MavlinkManager, SerialPortEntry,
};
use crate::param_manager::{FcParam, ParamChange, ParamManager, ParamWriteResult};
use crate::radxa_bridge::{RadxaBridgeConfig, RadxaBridgeState};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkConnectionConfig {
    pub mode: String, // "simulation" | "serial" | "udp"
    pub port: Option<String>,
    pub baud: Option<u32>,
    pub udp_address: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KillCommandResponse {
    pub force_disarm: CommandAckResult,
    pub flight_termination: CommandAckResult,
}

#[tauri::command]
pub fn list_serial_ports() -> Result<Vec<SerialPortEntry>, String> {
    enumerate_serial_ports()
}

#[tauri::command]
pub async fn connect_link(
    app: AppHandle,
    manager: State<'_, MavlinkManager>,
    config: LinkConnectionConfig,
) -> Result<String, String> {
    match config.mode.as_str() {
        "simulation" => {
            manager.disconnect().await;
            Ok("Simulation mode active".to_string())
        }
        "serial" => {
            let port = config
                .port
                .ok_or_else(|| "Serial port is required".to_string())?;
            let baud = config.baud.unwrap_or(57600);
            let address = format!("serial:{port}:{baud}");
            manager.connect(app, address).await
        }
        "udp" => {
            let udp = config
                .udp_address
                .unwrap_or_else(|| "udpin:0.0.0.0:14550".to_string());
            let address = if udp.starts_with("udpin:") || udp.starts_with("udpout:") {
                udp
            } else {
                format!("udpin:{udp}")
            };
            manager.connect(app, address).await
        }
        other => Err(format!("Unsupported link mode: {other}")),
    }
}

#[tauri::command]
pub async fn disconnect_link(manager: State<'_, MavlinkManager>) -> Result<(), String> {
    manager.disconnect().await;
    Ok(())
}

#[tauri::command]
pub async fn set_flight_mode(
    manager: State<'_, MavlinkManager>,
    mode: String,
) -> Result<CommandAckResult, String> {
    let custom_mode = arducopter_mode_id(&mode)
        .ok_or_else(|| format!("Unsupported ArduCopter mode: {mode}"))?;
    manager
        .send_command_long(
            MavCmd::MAV_CMD_DO_SET_MODE,
            [1.0, custom_mode as f32, 0.0, 0.0, 0.0, 0.0, 0.0],
            &format!("SET_MODE({mode})"),
        )
        .await
}

#[tauri::command]
pub async fn cmd_hold(manager: State<'_, MavlinkManager>) -> Result<CommandAckResult, String> {
    manager
        .send_command_long(
            MavCmd::MAV_CMD_DO_SET_MODE,
            [1.0, 5.0, 0.0, 0.0, 0.0, 0.0, 0.0], // LOITER = 5
            "HOLD(LOITER)",
        )
        .await
}

#[tauri::command]
pub async fn cmd_land(manager: State<'_, MavlinkManager>) -> Result<CommandAckResult, String> {
    manager
        .send_command_long(
            MavCmd::MAV_CMD_NAV_LAND,
            [0.0; 7],
            "MAV_CMD_NAV_LAND",
        )
        .await
}

#[tauri::command]
pub async fn cmd_arm_disarm(
    manager: State<'_, MavlinkManager>,
    arm: bool,
) -> Result<CommandAckResult, String> {
    manager
        .send_command_long(
            MavCmd::MAV_CMD_COMPONENT_ARM_DISARM,
            [if arm { 1.0 } else { 0.0 }, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
            if arm { "ARM" } else { "DISARM" },
        )
        .await
}

#[tauri::command]
pub async fn cmd_guided_goto(
    manager: State<'_, MavlinkManager>,
    x: f32,
    y: f32,
    z: f32,
) -> Result<(), String> {
    manager.send_guided_local_ned(x, y, z).await
}

#[tauri::command]
pub async fn cmd_emergency_kill(
    manager: State<'_, MavlinkManager>,
) -> Result<KillCommandResponse, String> {
    // 1. ArduPilot magic force-disarm (param1 = 0, param2 = 21196)
    let force_disarm = manager
        .send_command_long(
            MavCmd::MAV_CMD_COMPONENT_ARM_DISARM,
            [0.0, 21196.0, 0.0, 0.0, 0.0, 0.0, 0.0],
            "MAV_CMD_COMPONENT_ARM_DISARM(0, 21196)",
        )
        .await?;

    // 2. Immediate flight termination
    let flight_termination = manager
        .send_command_long(
            MavCmd::MAV_CMD_DO_FLIGHTTERMINATION,
            [1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
            "MAV_CMD_DO_FLIGHTTERMINATION",
        )
        .await?;

    Ok(KillCommandResponse {
        force_disarm,
        flight_termination,
    })
}

#[tauri::command]
pub async fn get_radxa_config(
    radxa: State<'_, RadxaBridgeState>,
) -> Result<RadxaBridgeConfig, String> {
    Ok(radxa.config.read().await.clone())
}

#[tauri::command]
pub async fn set_radxa_endpoint(
    radxa: State<'_, RadxaBridgeState>,
    ws_url: String,
) -> Result<RadxaBridgeConfig, String> {
    let mut cfg = radxa.config.write().await;
    cfg.ws_url = ws_url.clone();
    cfg.last_status = format!("Configured {ws_url}");
    Ok(cfg.clone())
}

#[tauri::command]
pub async fn fetch_all_params(
    app: AppHandle,
    mavlink: State<'_, MavlinkManager>,
    params: State<'_, ParamManager>,
) -> Result<Vec<FcParam>, String> {
    params.fetch_all_params(app, &mavlink).await
}

#[tauri::command]
pub async fn get_cached_params(params: State<'_, ParamManager>) -> Result<Vec<FcParam>, String> {
    Ok(params.get_cached_params().await)
}

#[tauri::command]
pub async fn write_params(
    mavlink: State<'_, MavlinkManager>,
    params: State<'_, ParamManager>,
    changes: Vec<ParamChange>,
) -> Result<Vec<ParamWriteResult>, String> {
    params.write_params(&mavlink, changes).await
}

#[tauri::command]
pub async fn reboot_fc(
    mavlink: State<'_, MavlinkManager>,
    params: State<'_, ParamManager>,
) -> Result<CommandAckResult, String> {
    params.reboot_fc(&mavlink).await
}
