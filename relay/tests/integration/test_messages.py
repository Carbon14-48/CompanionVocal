import time

import pytest
from starlette.websockets import WebSocketDisconnect

from tests.integration.conftest import receive_until


def test_message_flow_sent_delivered_read(client, linked):
    """FP2: a relative's message reaches the box at once; the page sees 'delivered' then 'read'."""
    user, box = linked
    with (
        client.websocket_connect("/ws/box", headers=box.ws_headers) as ws_box,
        client.websocket_connect(f"/ws/proche?token={user.token}") as page,
    ):
        sync = receive_until(ws_box, "sync")
        assert sync["reminders"] == []
        assert sync["settings"]["sleep_start"] == "22:00:00"

        started = time.monotonic()
        r = client.post(
            f"/api/devices/{box.id}/messages",
            json={"text": "  Bonjour Mamie, je passe dimanche !  "},
            headers=user.headers,
        )
        assert r.status_code == 201
        sent = r.json()
        assert sent["status"] == "sent"
        assert sent["text"] == "Bonjour Mamie, je passe dimanche !"
        assert sent["author_name"] == "Camille"

        pushed = receive_until(ws_box, "message")
        assert time.monotonic() - started < 2  # FP2 target
        assert pushed["id"] == sent["id"]
        assert pushed["text"] == sent["text"]
        assert pushed["author_name"] == "Camille"

        assert receive_until(page, "message_new")["message"]["id"] == sent["id"]

        ws_box.send_json({"type": "ack", "message_id": sent["id"], "status": "delivered"})
        update = receive_until(page, "message_status")["message"]
        assert update["status"] == "delivered" and update["delivered_at"]

        ws_box.send_json({"type": "ack", "message_id": sent["id"], "status": "read"})
        update = receive_until(page, "message_status")["message"]
        assert update["status"] == "read" and update["read_at"]

        # A late "delivered" ack must not move the status backwards.
        ws_box.send_json({"type": "ack", "message_id": sent["id"], "status": "delivered"})
        ws_box.send_json({"type": "ping"})
        assert receive_until(ws_box, "pong")

    [stored] = client.get(f"/api/devices/{box.id}/messages", headers=user.headers).json()
    assert stored["status"] == "read"


def test_read_ack_without_delivered_sets_both_times(client, linked):
    user, box = linked
    sent = client.post(
        f"/api/devices/{box.id}/messages", json={"text": "Coucou"}, headers=user.headers
    ).json()
    with client.websocket_connect("/ws/box", headers=box.ws_headers) as ws_box:
        receive_until(ws_box, "message")
        ws_box.send_json({"type": "ack", "message_id": sent["id"], "status": "read"})
        ws_box.send_json({"type": "ping"})
        receive_until(ws_box, "pong")
    [stored] = client.get(f"/api/devices/{box.id}/messages", headers=user.headers).json()
    assert stored["status"] == "read"
    assert stored["delivered_at"] and stored["read_at"]


def test_messages_sent_while_offline_arrive_on_connect(client, linked):
    user, box = linked
    for text in ("Premier", "Deuxième"):
        client.post(f"/api/devices/{box.id}/messages", json={"text": text}, headers=user.headers)

    with client.websocket_connect("/ws/box", headers=box.ws_headers) as ws_box:
        assert ws_box.receive_json()["type"] == "sync"
        first, second = ws_box.receive_json(), ws_box.receive_json()
        assert [first["text"], second["text"]] == ["Premier", "Deuxième"]
        ws_box.send_json({"type": "ack", "message_id": first["id"], "status": "delivered"})
        ws_box.send_json({"type": "ping"})
        receive_until(ws_box, "pong")

    # Only the message that was not acknowledged is sent again.
    with client.websocket_connect("/ws/box", headers=box.ws_headers) as ws_box:
        assert ws_box.receive_json()["type"] == "sync"
        assert ws_box.receive_json()["text"] == "Deuxième"


def test_other_members_see_new_messages_live(client, linked, register):
    camille, box = linked
    paul = register("Paul")
    client.post("/api/devices/link", json={"pairing_code": box.pairing_code}, headers=paul.headers)
    with client.websocket_connect(f"/ws/proche?token={paul.token}") as page:
        client.post(
            f"/api/devices/{box.id}/messages", json={"text": "Hello"}, headers=camille.headers
        )
        event = receive_until(page, "message_new")
        assert event["message"]["author_name"] == "Camille"


def test_message_validation(client, linked):
    user, box = linked
    url = f"/api/devices/{box.id}/messages"
    assert client.post(url, json={"text": "   "}, headers=user.headers).status_code == 422
    assert client.post(url, json={"text": "a" * 1001}, headers=user.headers).status_code == 422


def test_box_cannot_ack_another_boxs_message(client, linked, make_box):
    user, box = linked
    other_box = make_box("Robert")
    sent = client.post(
        f"/api/devices/{box.id}/messages", json={"text": "Secret"}, headers=user.headers
    ).json()
    with client.websocket_connect("/ws/box", headers=other_box.ws_headers) as ws_other:
        receive_until(ws_other, "sync")
        ws_other.send_json({"type": "ack", "message_id": sent["id"], "status": "read"})
        assert receive_until(ws_other, "error")["code"] == "unknown_message"
    [stored] = client.get(f"/api/devices/{box.id}/messages", headers=user.headers).json()
    assert stored["status"] == "sent"


def test_box_rejects_invalid_events(client, linked):
    _, box = linked
    with client.websocket_connect("/ws/box", headers=box.ws_headers) as ws_box:
        receive_until(ws_box, "sync")
        ws_box.send_json({"type": "launch_rocket"})
        assert receive_until(ws_box, "error")["code"] == "invalid_event"


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer wrong-token"}])
def test_box_needs_a_valid_token(client, headers):
    with client.websocket_connect("/ws/box", headers=headers) as ws_box:
        with pytest.raises(WebSocketDisconnect) as closed:
            ws_box.receive_json()
    assert closed.value.code == 4401


def test_page_socket_needs_a_valid_token(client):
    with client.websocket_connect("/ws/proche?token=nope") as page:
        with pytest.raises(WebSocketDisconnect) as closed:
            page.receive_text()
    assert closed.value.code == 4401


def test_page_socket_ping(client, register):
    user = register()
    with client.websocket_connect(f"/ws/proche?token={user.token}") as page:
        page.send_text("ping")
        assert page.receive_text() == "pong"
