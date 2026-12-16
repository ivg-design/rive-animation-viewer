use super::*;

#[test]
fn hello_identifies_legacy_and_explicit_app_roles() {
    assert!(matches!(
        parse_bridge_peer_role(&json!({ "bridgeHello": "rav-app" })),
        Some(BridgePeerRole::App(AppPeerKind::Legacy))
    ));
    assert!(matches!(
        parse_bridge_peer_role(&json!({ "bridgeHello": "rav-app", "appKind": "browser" })),
        Some(BridgePeerRole::App(AppPeerKind::Browser))
    ));
    assert!(matches!(
        parse_bridge_peer_role(&json!({ "bridgeHello": "rav-app", "appKind": "desktop" })),
        Some(BridgePeerRole::App(AppPeerKind::Desktop))
    ));
}

fn request(port: u16, origins: &[&str]) -> Request {
    let mut builder = Request::builder().header(header::HOST, format!("127.0.0.1:{port}"));
    for origin in origins {
        builder = builder.header(header::ORIGIN, *origin);
    }
    builder.body(()).unwrap()
}

#[test]
fn rejects_unknown_opaque_and_duplicate_origins() {
    for origins in [
        &["https://example.invalid"][..],
        &["null"],
        &[""],
        &["tauri://localhost", "tauri://localhost"],
        &["http://tauri.localhost.example.invalid"],
        &["http://localhost:1420"],
    ] {
        assert!(bridge_origin(&request(9274, origins), 9274, false).is_none());
    }
}

#[test]
fn checks_host_authority_and_filters_roles_for_each_origin() {
    let native = bridge_origin(&request(9274, &[]), 9274, false).unwrap();
    assert!(matches!(
        native.authorize(BridgePeerRole::Client),
        Some(BridgePeerRole::Client)
    ));
    let desktop = BridgePeerRole::App(AppPeerKind::Desktop);
    assert!(native.authorize(desktop).is_none());

    for origin in [
        "tauri://localhost",
        "http://tauri.localhost",
        "https://tauri.localhost",
    ] {
        let app = bridge_origin(&request(9274, &[origin]), 9274, false).unwrap();
        assert!(app.authorize(BridgePeerRole::Client).is_none());
        assert!(matches!(
            app.authorize(desktop),
            Some(BridgePeerRole::App(AppPeerKind::Desktop))
        ));
    }

    let preview = bridge_origin(&request(9278, &["http://localhost:1421"]), 9278, true).unwrap();
    assert!(preview.authorize(BridgePeerRole::Client).is_none());
    assert!(matches!(
        preview.authorize(desktop),
        Some(BridgePeerRole::App(AppPeerKind::Browser))
    ));

    let wrong_host = Request::builder()
        .header(header::HOST, "example.invalid:9274")
        .body(())
        .unwrap();
    assert!(bridge_origin(&wrong_host, 9274, false).is_none());
}

#[tokio::test]
async fn rejects_untrusted_upgrade_before_reading_a_peer_message() {
    use tokio_tungstenite::tungstenite::{client::IntoClientRequest, Error};

    let listener = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
    let address = listener.local_addr().unwrap();
    let server = async {
        let (stream, _) = listener.accept().await.unwrap();
        assert!(accept_bridge_peer(stream, address.port()).await.is_err());
    };
    let client = async {
        let mut request = format!("ws://{address}").into_client_request().unwrap();
        request.headers_mut().insert(
            header::ORIGIN,
            header::HeaderValue::from_static("https://example.invalid"),
        );
        let result = connect_async(request).await;
        assert!(
            matches!(result, Err(Error::Http(response)) if response.status() == StatusCode::FORBIDDEN)
        );
    };
    tokio::join!(server, client);
}

#[tokio::test]
async fn admits_the_packaged_app_and_native_client() {
    use tokio_tungstenite::tungstenite::client::IntoClientRequest;

    for (present_origin, greeting) in [
        (
            Some("tauri://localhost"),
            json!({"bridgeHello":"rav-app","appKind":"desktop"}),
        ),
        (None, json!({"bridgeHello":"rav-mcp-client"})),
    ] {
        let listener = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
        let address = listener.local_addr().unwrap();
        let server = async {
            let (stream, _) = listener.accept().await.unwrap();
            let (_socket, role) = accept_bridge_peer(stream, address.port()).await.unwrap();
            if present_origin.is_some() {
                assert!(matches!(role, BridgePeerRole::App(AppPeerKind::Desktop)));
            } else {
                assert!(matches!(role, BridgePeerRole::Client));
            }
        };
        let client = async {
            let mut request = format!("ws://{address}").into_client_request().unwrap();
            if let Some(origin) = present_origin {
                request
                    .headers_mut()
                    .insert(header::ORIGIN, header::HeaderValue::from_static(origin));
            }
            let (mut socket, _) = connect_async(request).await.unwrap();
            socket
                .send(Message::Text(greeting.to_string()))
                .await
                .unwrap();
        };
        tokio::join!(server, client);
    }
}
