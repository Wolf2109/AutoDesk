mod models;
mod detector;
use wasm_bindgen::prelude::*;
#[wasm_bindgen]
pub fn scan(data: &[u8], family: &str) -> String {
    let id = detector::ECUIdentifier::identify(data);
    let maps = detector::MapDetector::new().detect_maps_with_options(data, if family == "auto" { None } else { Some(family) }, false);
    serde_json::json!({"identification":id,"maps":maps}).to_string()
}
