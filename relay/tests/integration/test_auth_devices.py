from tests.integration.conftest import receive_until


def test_register_login_me(client, register):
    user = register("Camille")
    r = client.get("/api/auth/me", headers=user.headers)
    assert r.status_code == 200
    assert r.json()["display_name"] == "Camille"

    r = client.post(
        "/api/auth/login", json={"email": "CAMILLE@example.com", "password": "motdepasse1"}
    )
    assert r.status_code == 200
    assert r.json()["user"]["email"] == "camille@example.com"


def test_duplicate_email(client, register):
    register("Camille")
    r = client.post(
        "/api/auth/register",
        json={"email": "Camille@Example.com", "password": "motdepasse1", "display_name": "C2"},
    )
    assert r.status_code == 409
    assert r.json() == {"code": "email_taken"}


def test_wrong_password_and_unknown_email_look_the_same(client, register):
    register("Camille")
    wrong = client.post(
        "/api/auth/login", json={"email": "camille@example.com", "password": "mauvais-mdp"}
    )
    unknown = client.post(
        "/api/auth/login", json={"email": "personne@example.com", "password": "mauvais-mdp"}
    )
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json() == {"code": "invalid_credentials"}


def test_validation_errors_are_codes(client):
    r = client.post("/api/auth/register", json={"email": "x", "password": "1", "display_name": ""})
    assert r.status_code == 422
    body = r.json()
    assert body["code"] == "validation_error"
    assert {tuple(f["loc"]) for f in body["fields"]} == {
        ("email",),
        ("password",),
        ("display_name",),
    }


def test_protected_routes_need_a_token(client):
    assert client.get("/api/devices").json() == {"code": "not_authenticated"}
    r = client.get("/api/devices", headers={"Authorization": "Bearer nope"})
    assert r.status_code == 401
    assert r.json() == {"code": "invalid_token"}


def test_unknown_api_route_is_json_404(client):
    r = client.get("/api/nothing-here")
    assert r.status_code == 404
    assert r.json() == {"code": "not_found"}


def test_link_box_first_is_owner_then_member(client, register, make_box):
    box = make_box("Jeanne")
    camille, paul = register("Camille"), register("Paul")

    r = client.post(
        "/api/devices/link",
        json={"pairing_code": box.pairing_code.lower()},
        headers=camille.headers,
    )
    assert r.status_code == 201
    assert r.json()["role"] == "owner"
    assert r.json()["name"] == "Boîtier de Jeanne"
    assert r.json()["online"] is False

    r = client.post(
        "/api/devices/link", json={"pairing_code": box.pairing_code}, headers=paul.headers
    )
    assert r.json()["role"] == "member"

    r = client.post(
        "/api/devices/link", json={"pairing_code": box.pairing_code}, headers=paul.headers
    )
    assert r.status_code == 409
    assert r.json() == {"code": "already_linked"}

    devices = client.get("/api/devices", headers=paul.headers).json()
    assert [d["id"] for d in devices] == [box.id]


def test_bad_pairing_code(client, register):
    user = register()
    r = client.post("/api/devices/link", json={"pairing_code": "ZZZZZZ"}, headers=user.headers)
    assert r.status_code == 404
    assert r.json() == {"code": "invalid_pairing_code"}


def test_other_people_cannot_reach_a_box(client, linked, register):
    _, box = linked
    stranger = register("Intrus")
    base = f"/api/devices/{box.id}"
    for method, path, body in [
        ("get", base, None),
        ("get", f"{base}/messages", None),
        ("post", f"{base}/messages", {"text": "coucou"}),
        ("get", f"{base}/reminders", None),
        ("get", f"{base}/settings", None),
        ("get", f"{base}/alerts", None),
        ("delete", f"{base}/data", None),
    ]:
        r = client.request(method, path, json=body, headers=stranger.headers)
        assert r.status_code == 404, (method, path)
    assert client.get("/api/devices", headers=stranger.headers).json() == []


def test_unlink(client, linked):
    user, box = linked
    assert client.delete(f"/api/devices/{box.id}/link", headers=user.headers).status_code == 204
    assert client.get("/api/devices", headers=user.headers).json() == []
    assert client.get(f"/api/devices/{box.id}", headers=user.headers).status_code == 404


def test_online_status_follows_box_connection(client, linked):
    user, box = linked
    with client.websocket_connect(f"/ws/proche?token={user.token}") as page:
        with client.websocket_connect("/ws/box", headers=box.ws_headers) as ws_box:
            receive_until(ws_box, "sync")
            event = receive_until(page, "box_status")
            assert event == {"type": "box_status", "device_id": box.id, "online": True}
            assert client.get(f"/api/devices/{box.id}", headers=user.headers).json()["online"]
        event = receive_until(page, "box_status")
        assert event["online"] is False
