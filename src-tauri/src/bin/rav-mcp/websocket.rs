use anyhow::{anyhow, Context, Result};
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use std::time::Duration;
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::mpsc;
use tokio::time::timeout;
use tokio_tungstenite::tungstenite::handshake::server::{ErrorResponse, Request};
use tokio_tungstenite::tungstenite::http::{header, StatusCode};
use tokio_tungstenite::{accept_hdr_async, connect_async, tungstenite::Message, WebSocketStream};

use crate::bridge::Bridge;
use crate::support::constants::RECONNECT_DELAY_MS;

#[derive(Clone, Copy, Eq, Ord, PartialEq, PartialOrd)]
pub enum AppPeerKind {
    /// A browser preview is useful when it is the only app connected, but must
    /// never supersede a packaged desktop RAV instance on the same DEV bridge.
    Browser,
    /// Older RAV clients did not declare an app kind. Keep them routable for
    /// backwards compatibility, but below an explicitly identified desktop.
    Legacy,
    /// Packaged RAV desktop applications are the authoritative MCP endpoint.
    Desktop,
}

#[derive(Clone, Copy, Eq, PartialEq)]
pub enum BridgePeerRole {
    App(AppPeerKind),
    Client,
}

fn parse_bridge_peer_role(message: &Value) -> Option<BridgePeerRole> {
    match message.get("bridgeHello").and_then(Value::as_str) {
        Some("rav-app") => Some(BridgePeerRole::App(
            match message.get("appKind").and_then(Value::as_str) {
                Some("desktop") => AppPeerKind::Desktop,
                Some("browser") => AppPeerKind::Browser,
                _ => AppPeerKind::Legacy,
            },
        )),
        Some("rav-mcp-client") => Some(BridgePeerRole::Client),
        _ => None,
    }
}

const ISOLATED_DEV_PORT: u16 = 9278;
const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Clone, Copy)]
enum BridgeOrigin {
    NativeClient,
    PackagedApp,
    DevPreview,
}

impl BridgeOrigin {
    fn authorize(self, role: BridgePeerRole) -> Option<BridgePeerRole> {
        match (self, role) {
            (Self::NativeClient, BridgePeerRole::Client) => Some(role),
            (Self::PackagedApp, BridgePeerRole::App(_)) => Some(role),
            // A browser and a Tauri dev window can share the dev server's origin.
            // Neither gets priority over a packaged app based on a claimed kind.
            (Self::DevPreview, BridgePeerRole::App(_)) => {
                Some(BridgePeerRole::App(AppPeerKind::Browser))
            }
            _ => None,
        }
    }
}

fn bridge_origin(request: &Request, port: u16, allow_dev_origins: bool) -> Option<BridgeOrigin> {
    let mut hosts = request.headers().get_all(header::HOST).iter();
    let host = hosts.next()?.to_str().ok()?;
    if hosts.next().is_some()
        || (host != format!("127.0.0.1:{port}") && host != format!("localhost:{port}"))
    {
        return None;
    }

    let mut origins = request.headers().get_all(header::ORIGIN).iter();
    let Some(origin) = origins.next() else {
        return Some(BridgeOrigin::NativeClient);
    };
    if origins.next().is_some() {
        return None;
    }
    match origin.to_str().ok()? {
        "tauri://localhost" | "http://tauri.localhost" | "https://tauri.localhost" => {
            Some(BridgeOrigin::PackagedApp)
        }
        "http://localhost:1420"
        | "http://127.0.0.1:1420"
        | "http://localhost:1421"
        | "http://127.0.0.1:1421"
            if allow_dev_origins =>
        {
            Some(BridgeOrigin::DevPreview)
        }
        _ => None,
    }
}

async fn accept_bridge_peer(
    stream: TcpStream,
    port: u16,
) -> Result<(WebSocketStream<TcpStream>, BridgePeerRole)> {
    let mut origin = None;
    let mut socket = accept_hdr_async(stream, |request: &Request, response| {
        let allow_dev_origins = cfg!(debug_assertions) || port == ISOLATED_DEV_PORT;
        origin = bridge_origin(request, port, allow_dev_origins);
        if origin.is_none() {
            let mut rejection = ErrorResponse::default();
            *rejection.status_mut() = StatusCode::FORBIDDEN;
            return Err(rejection);
        }
        Ok(response)
    })
    .await
    .context("bridge upgrade refused")?;

    let hello = match socket.next().await {
        Some(Ok(Message::Text(text))) => serde_json::from_str::<Value>(&text)?,
        Some(Ok(Message::Binary(bytes))) => serde_json::from_slice::<Value>(&bytes)?,
        _ => return Err(anyhow!("bridge peer did not send a valid handshake")),
    };
    let role = parse_bridge_peer_role(&hello)
        .and_then(|role| origin.and_then(|origin| origin.authorize(role)))
        .ok_or_else(|| anyhow!("bridge peer role is not permitted for this origin"))?;
    Ok((socket, role))
}

pub async fn run_websocket_bridge(bridge: Bridge, ws_port: u16) -> Result<()> {
    let listener = TcpListener::bind(("127.0.0.1", ws_port))
        .await
        .with_context(|| format!("failed to bind WebSocket bridge on 127.0.0.1:{ws_port}"))?;

    let ws_port = listener.local_addr()?.port();
    eprintln!("[rav-mcp] WebSocket bridge listening on ws://127.0.0.1:{ws_port}");

    loop {
        let (stream, _) = listener.accept().await?;
        let bridge_clone = bridge.clone();

        tokio::spawn(async move {
            let (websocket, role) =
                match timeout(HANDSHAKE_TIMEOUT, accept_bridge_peer(stream, ws_port)).await {
                    Ok(Ok(peer)) => peer,
                    Ok(Err(error)) => {
                        eprintln!("[rav-mcp] WebSocket handshake failed: {error}");
                        return;
                    }
                    Err(_) => {
                        eprintln!("[rav-mcp] WebSocket handshake timed out");
                        return;
                    }
                };

            let (mut sink, mut stream) = websocket.split();
            let (tx, mut rx) = mpsc::unbounded_channel::<String>();
            let connection_id = bridge_clone.register_bridge_peer(role, tx.clone()).await;

            match role {
                BridgePeerRole::App(_) => eprintln!("[rav-mcp] RAV connected"),
                BridgePeerRole::Client => eprintln!("[rav-mcp] MCP client connected"),
            }

            let write_task = tokio::spawn(async move {
                while let Some(payload) = rx.recv().await {
                    if sink.send(Message::Text(payload)).await.is_err() {
                        break;
                    }
                }
            });

            while let Some(message) = stream.next().await {
                match message {
                    Ok(Message::Text(text)) => match serde_json::from_str::<Value>(&text) {
                        Ok(value) => {
                            if parse_bridge_peer_role(&value).is_some() {
                                continue;
                            }
                            match role {
                                BridgePeerRole::App(_) => {
                                    bridge_clone.relay_app_response(connection_id, value).await
                                }
                                BridgePeerRole::Client => {
                                    let request_id =
                                        value.get("id").cloned().unwrap_or(Value::Null);
                                    if let Err(error) = bridge_clone
                                        .relay_client_request(connection_id, value)
                                        .await
                                    {
                                        let _ = tx.send(
                                            json!({ "id": request_id, "error": error.to_string() })
                                                .to_string(),
                                        );
                                    }
                                }
                            }
                        }
                        Err(_) => eprintln!("[rav-mcp] Received invalid JSON from bridge peer"),
                    },
                    Ok(Message::Binary(bytes)) => match serde_json::from_slice::<Value>(&bytes) {
                        Ok(value) => {
                            if parse_bridge_peer_role(&value).is_some() {
                                continue;
                            }
                            match role {
                                BridgePeerRole::App(_) => {
                                    bridge_clone.relay_app_response(connection_id, value).await
                                }
                                BridgePeerRole::Client => {
                                    let request_id =
                                        value.get("id").cloned().unwrap_or(Value::Null);
                                    if let Err(error) = bridge_clone
                                        .relay_client_request(connection_id, value)
                                        .await
                                    {
                                        let _ = tx.send(
                                            json!({ "id": request_id, "error": error.to_string() })
                                                .to_string(),
                                        );
                                    }
                                }
                            }
                        }
                        Err(_) => eprintln!("[rav-mcp] Received invalid JSON from bridge peer"),
                    },
                    Ok(Message::Close(_)) => break,
                    Ok(_) => {}
                    Err(error) => {
                        eprintln!("[rav-mcp] WebSocket error: {error}");
                        break;
                    }
                }
            }

            write_task.abort();
            bridge_clone
                .handle_bridge_disconnect(
                    connection_id,
                    role,
                    match role {
                        BridgePeerRole::App(_) => "RAV disconnected".into(),
                        BridgePeerRole::Client => "MCP client disconnected".into(),
                    },
                )
                .await;
            match role {
                BridgePeerRole::App(_) => eprintln!("[rav-mcp] RAV disconnected"),
                BridgePeerRole::Client => eprintln!("[rav-mcp] MCP client disconnected"),
            }
        });
    }
}

pub async fn run_websocket_client_bridge(bridge: Bridge, ws_port: u16) -> Result<()> {
    let url = format!("ws://127.0.0.1:{ws_port}");

    loop {
        let websocket = match connect_async(url.as_str()).await {
            Ok((websocket, _)) => websocket,
            Err(_error) => {
                tokio::time::sleep(std::time::Duration::from_millis(RECONNECT_DELAY_MS)).await;
                continue;
            }
        };

        let (mut sink, mut stream) = websocket.split();
        sink.send(Message::Text(
            json!({ "bridgeHello": "rav-mcp-client" }).to_string(),
        ))
        .await
        .context("failed to send MCP client handshake")?;
        let (tx, mut rx) = mpsc::unbounded_channel::<String>();
        let connection_id = bridge.register_connection(tx).await;

        let write_task = tokio::spawn(async move {
            while let Some(payload) = rx.recv().await {
                if sink.send(Message::Text(payload)).await.is_err() {
                    break;
                }
            }
        });

        while let Some(message) = stream.next().await {
            match message {
                Ok(Message::Text(text)) => match serde_json::from_str::<Value>(&text) {
                    Ok(value) => bridge.handle_incoming_message(value).await,
                    Err(_) => eprintln!("[rav-mcp] Received invalid JSON from bridge"),
                },
                Ok(Message::Binary(bytes)) => match serde_json::from_slice::<Value>(&bytes) {
                    Ok(value) => bridge.handle_incoming_message(value).await,
                    Err(_) => eprintln!("[rav-mcp] Received invalid JSON from bridge"),
                },
                Ok(Message::Close(_)) => break,
                Ok(_) => {}
                Err(error) => {
                    eprintln!("[rav-mcp] Bridge socket error: {error}");
                    break;
                }
            }
        }

        write_task.abort();
        bridge
            .handle_disconnect(connection_id, "RAV bridge disconnected".into())
            .await;
        tokio::time::sleep(std::time::Duration::from_millis(RECONNECT_DELAY_MS)).await;
    }
}

#[cfg(test)]
mod tests;
