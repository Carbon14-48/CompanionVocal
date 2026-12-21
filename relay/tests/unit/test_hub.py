import uuid

from app.hub import Hub


class FakeSocket:
    def __init__(self, fail: bool = False):
        self.sent: list[dict] = []
        self.fail = fail

    async def send_json(self, data):
        if self.fail:
            raise RuntimeError("closed")
        self.sent.append(data)


async def test_box_online_state():
    hub, device = Hub(), uuid.uuid4()
    ws = FakeSocket()
    assert not hub.is_online(device)
    hub.add_box(device, ws)
    assert hub.is_online(device)
    hub.remove_box(device, ws)
    assert not hub.is_online(device)
    hub.remove_box(device, ws)  # removing twice is harmless


async def test_send_box_reaches_all_connections():
    hub, device = Hub(), uuid.uuid4()
    a, b = FakeSocket(), FakeSocket()
    hub.add_box(device, a)
    hub.add_box(device, b)
    assert await hub.send_box(device, {"type": "message"})
    assert a.sent == b.sent == [{"type": "message"}]


async def test_send_box_offline_returns_false():
    assert not await Hub().send_box(uuid.uuid4(), {"type": "message"})


async def test_dead_box_socket_is_dropped():
    hub, device = Hub(), uuid.uuid4()
    hub.add_box(device, FakeSocket(fail=True))
    assert not await hub.send_box(device, {"x": 1})
    assert not hub.is_online(device)


async def test_send_users_only_targets_given_users():
    hub = Hub()
    u1, u2, u3 = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    s1, s1b, s2, s3 = FakeSocket(), FakeSocket(), FakeSocket(), FakeSocket()
    hub.add_user(u1, s1)
    hub.add_user(u1, s1b)
    hub.add_user(u2, s2)
    hub.add_user(u3, s3)
    sent = await hub.send_users([u1, u2, u1], {"type": "alert"})
    assert sent == 3
    assert s1.sent == s1b.sent == s2.sent == [{"type": "alert"}]
    assert s3.sent == []


async def test_dead_user_socket_is_dropped():
    hub, user = Hub(), uuid.uuid4()
    dead, alive = FakeSocket(fail=True), FakeSocket()
    hub.add_user(user, dead)
    hub.add_user(user, alive)
    assert await hub.send_users([user], {"n": 1}) == 1
    assert await hub.send_users([user], {"n": 2}) == 1
    assert alive.sent == [{"n": 1}, {"n": 2}]
