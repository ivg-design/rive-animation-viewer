use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::process::Child;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};
use tauri_plugin_updater::Update;

#[derive(Deserialize)]
pub struct DemoBundlePayload {
    pub file_name: String,
    pub animation_base64: String,
    pub runtime_name: String,
    pub runtime_version: Option<String>,
    pub runtime_script: String,
    #[serde(default)]
    pub runtime_wasm_base64: Option<String>,
    pub runtime_wasm_fallback_base64: Option<String>,
    pub autoplay: bool,
    #[serde(default)]
    pub enable_gpu_canvas: bool,
    pub layout_alignment: String,
    pub layout_fit: String,
    pub state_machines: Vec<String>,
    #[serde(default)]
    pub animations: Vec<String>,
    pub artboard_name: Option<String>,
    pub canvas_color: Option<String>,
    #[serde(default)]
    pub canvas_sizing: Option<String>,
    #[serde(default)]
    pub canvas_transparent: bool,
    #[serde(default)]
    pub control_selection_keys: Option<String>,
    #[serde(default)]
    pub control_snapshot: Option<String>,
    #[serde(default)]
    pub inspection_metadata: Option<String>,
    #[serde(default)]
    pub default_instantiation_package_source: String,
    #[serde(default)]
    pub editor_code: String,
    #[serde(default)]
    pub instantiation_code: String,
    #[serde(default)]
    pub instantiation_snippets: Option<String>,
    #[serde(default)]
    pub instantiation_source_mode: String,
    pub layout_state: Option<String>,
    #[serde(default)]
    pub view_model_instance_name: Option<String>,
    pub vm_hierarchy: Option<String>,
}

pub struct OpenedFiles(pub Mutex<VecDeque<String>>);

#[derive(Default)]
pub struct NativeDialogState {
    active: AtomicBool,
}

pub struct NativeDialogLease<'a> {
    state: &'a NativeDialogState,
}

impl NativeDialogState {
    pub fn try_acquire(&self) -> Result<NativeDialogLease<'_>, String> {
        self.active
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .map_err(|_| "A native file dialog is already open.".to_string())?;
        Ok(NativeDialogLease { state: self })
    }
}

impl Drop for NativeDialogLease<'_> {
    fn drop(&mut self) {
        self.state.active.store(false, Ordering::Release);
    }
}

pub struct McpBridgeManager {
    pub child: Mutex<Option<Child>>,
    pub port: Mutex<u16>,
}

impl McpBridgeManager {
    pub fn new(port: u16) -> Self {
        Self {
            child: Mutex::new(None),
            port: Mutex::new(port),
        }
    }
}

#[derive(Default)]
pub struct PendingAppUpdate(pub Mutex<Option<Update>>);

#[derive(Serialize)]
pub struct NodeRuntimeStatus {
    pub installed: bool,
    pub path: Option<String>,
    pub version: Option<String>,
    pub source: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateStatus {
    pub available: bool,
    pub current_version: String,
    pub version: Option<String>,
    pub body: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateInstallResult {
    pub installed: bool,
    pub version: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpClientStatus {
    pub id: String,
    pub label: String,
    pub available: bool,
    pub installed: bool,
    pub configured: bool,
    pub method: String,
    pub cli_path: Option<String>,
    pub config_path: Option<String>,
    pub detail: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpSetupStatus {
    pub server_path: String,
    pub port: u16,
    pub targets: Vec<McpClientStatus>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpInstallResult {
    pub target: String,
    pub installed: bool,
    pub detail: String,
}
