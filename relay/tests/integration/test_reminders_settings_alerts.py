from tests.integration.conftest import receive_until

SETTINGS = {
    "sleep_start": "21:30",
    "sleep_end": "08:00",
    "inactivity_threshold_hours": 8,
    "max_initiatives_per_day": 4,
    "tts_speed": 0.8,
}


# --- reminders --------------------------------------------------------------


def test_reminder_crud_is_pushed_to_box(client, linked):
    user, box = linked
    url = f"/api/devices/{box.id}/reminders"
    with client.websocket_connect("/ws/box", headers=box.ws_headers) as ws_box:
        receive_until(ws_box, "sync")

        r = client.post(
            url,
            json={"label": "Cachet", "at_time": "12:00", "days": [0, 2, 4]},
            headers=user.headers,
        )
        assert r.status_code == 201
        reminder = r.json()
        pushed = receive_until(ws_box, "reminder_upsert")["reminder"]
        assert pushed == reminder
        assert pushed["at_time"] == "12:00:00"

        r = client.patch(f"{url}/{reminder['id']}", json={"active": False}, headers=user.headers)
        assert r.status_code == 200 and r.json()["active"] is False
        assert receive_until(ws_box, "reminder_upsert")["reminder"]["active"] is False

        # Switching to a one-off reminder clears the repeat days.
        r = client.patch(
            f"{url}/{reminder['id']}", json={"on_date": "2027-01-05"}, headers=user.headers
        )
        assert r.json()["days"] == [] and r.json()["on_date"] == "2027-01-05"
        receive_until(ws_box, "reminder_upsert")

        assert client.delete(f"{url}/{reminder['id']}", headers=user.headers).status_code == 204
        assert receive_until(ws_box, "reminder_delete")["id"] == reminder["id"]

    assert client.get(url, headers=user.headers).json() == []


def test_reminders_are_in_box_sync(client, linked):
    user, box = linked
    client.post(
        f"/api/devices/{box.id}/reminders",
        json={"label": "Kiné", "at_time": "15:00", "on_date": "2027-01-05"},
        headers=user.headers,
    )
    with client.websocket_connect("/ws/box", headers=box.ws_headers) as ws_box:
        [reminder] = receive_until(ws_box, "sync")["reminders"]
        assert reminder["label"] == "Kiné"


def test_reminder_list_sorted_by_time(client, linked):
    user, box = linked
    url = f"/api/devices/{box.id}/reminders"
    for label, at in [("Soir", "20:00"), ("Matin", "08:00"), ("Midi", "12:00")]:
        client.post(url, json={"label": label, "at_time": at, "days": [1]}, headers=user.headers)
    assert [r["label"] for r in client.get(url, headers=user.headers).json()] == [
        "Matin",
        "Midi",
        "Soir",
    ]


def test_reminder_validation(client, linked):
    user, box = linked
    url = f"/api/devices/{box.id}/reminders"
    r = client.post(url, json={"label": "x", "at_time": "12:00"}, headers=user.headers)
    assert r.status_code == 422
    created = client.post(
        url, json={"label": "x", "at_time": "12:00", "days": [1]}, headers=user.headers
    ).json()
    r = client.patch(f"{url}/{created['id']}", json={"days": []}, headers=user.headers)
    assert r.status_code == 422
    assert r.json() == {"code": "invalid_reminder"}


def test_reminder_of_another_box_is_not_found(client, linked, register, make_box):
    user, box = linked
    other_user, other_box = register("Paul"), make_box("Robert")
    client.post(
        "/api/devices/link",
        json={"pairing_code": other_box.pairing_code},
        headers=other_user.headers,
    )
    theirs = client.post(
        f"/api/devices/{other_box.id}/reminders",
        json={"label": "x", "at_time": "12:00", "days": [1]},
        headers=other_user.headers,
    ).json()
    # Right box id in the path, but the reminder belongs to someone else's box.
    url = f"/api/devices/{box.id}/reminders/{theirs['id']}"
    assert client.patch(url, json={"active": False}, headers=user.headers).status_code == 404
    assert client.delete(url, headers=user.headers).status_code == 404


# --- settings ---------------------------------------------------------------


def test_settings_defaults_update_and_push(client, linked):
    user, box = linked
    url = f"/api/devices/{box.id}/settings"
    defaults = client.get(url, headers=user.headers).json()
    assert defaults["sleep_start"] == "22:00:00" and defaults["sleep_end"] == "07:00:00"

    with client.websocket_connect("/ws/box", headers=box.ws_headers) as ws_box:
        receive_until(ws_box, "sync")
        r = client.put(url, json=SETTINGS, headers=user.headers)
        assert r.status_code == 200
        pushed = receive_until(ws_box, "settings")["settings"]
        assert pushed["sleep_start"] == "21:30:00"
        assert pushed["tts_speed"] == 0.8

    assert client.get(url, headers=user.headers).json()["inactivity_threshold_hours"] == 8


def test_settings_validation(client, linked):
    user, box = linked
    r = client.put(
        f"/api/devices/{box.id}/settings",
        json={**SETTINGS, "tts_speed": 3},
        headers=user.headers,
    )
    assert r.status_code == 422
    assert r.json()["fields"][0]["loc"] == ["tts_speed"]


# --- alerts -----------------------------------------------------------------


def test_box_alert_reaches_all_relatives_and_can_be_acknowledged(client, linked, register):
    camille, box = linked
    paul = register("Paul")
    client.post("/api/devices/link", json={"pairing_code": box.pairing_code}, headers=paul.headers)

    with (
        client.websocket_connect(f"/ws/proche?token={camille.token}") as page_c,
        client.websocket_connect(f"/ws/proche?token={paul.token}") as page_p,
        client.websocket_connect("/ws/box", headers=box.ws_headers) as ws_box,
    ):
        receive_until(ws_box, "sync")
        ws_box.send_json({"type": "alert", "kind": "emergency", "text": "Je suis tombée"})
        received = receive_until(ws_box, "alert_received")

        for page in (page_c, page_p):
            alert = receive_until(page, "alert")["alert"]
            assert alert["id"] == received["id"]
            assert alert["kind"] == "emergency"
            assert alert["acknowledged_at"] is None

        device = client.get(f"/api/devices/{box.id}", headers=camille.headers).json()
        assert device["unacknowledged_alerts"] == 1

        r = client.post(f"/api/devices/{box.id}/alerts/{received['id']}/ack", headers=paul.headers)
        assert r.status_code == 200
        assert r.json()["acknowledged_by_name"] == "Paul"
        acked = receive_until(page_c, "alert_ack")["alert"]
        assert acked["acknowledged_by_name"] == "Paul"

    # Acknowledging twice keeps the first person.
    r = client.post(f"/api/devices/{box.id}/alerts/{received['id']}/ack", headers=camille.headers)
    assert r.json()["acknowledged_by_name"] == "Paul"
    device = client.get(f"/api/devices/{box.id}", headers=camille.headers).json()
    assert device["unacknowledged_alerts"] == 0
    [alert] = client.get(f"/api/devices/{box.id}/alerts", headers=camille.headers).json()
    assert alert["text"] == "Je suis tombée"


def test_unknown_alert(client, linked):
    user, box = linked
    r = client.post(
        f"/api/devices/{box.id}/alerts/00000000-0000-0000-0000-000000000000/ack",
        headers=user.headers,
    )
    assert r.status_code == 404


# --- erasure ----------------------------------------------------------------


def test_owner_can_erase_data_member_cannot(client, linked, register):
    owner, box = linked
    member = register("Paul")
    client.post(
        "/api/devices/link", json={"pairing_code": box.pairing_code}, headers=member.headers
    )
    base = f"/api/devices/{box.id}"
    client.post(f"{base}/messages", json={"text": "Bonjour"}, headers=owner.headers)
    client.post(
        f"{base}/reminders",
        json={"label": "x", "at_time": "12:00", "days": [1]},
        headers=owner.headers,
    )
    with client.websocket_connect("/ws/box", headers=box.ws_headers) as ws_box:
        receive_until(ws_box, "sync")
        ws_box.send_json({"type": "alert", "kind": "inactivity", "text": ""})
        receive_until(ws_box, "alert_received")

    r = client.delete(f"{base}/data", headers=member.headers)
    assert r.status_code == 403
    assert r.json() == {"code": "owner_only"}

    assert client.delete(f"{base}/data", headers=owner.headers).status_code == 204
    for path in ("messages", "reminders", "alerts"):
        assert client.get(f"{base}/{path}", headers=owner.headers).json() == []
    # The box and its members are kept.
    assert client.get(base, headers=member.headers).status_code == 200
