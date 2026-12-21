"""In-memory registry of open WebSockets: boxes by device id, relatives' pages by user id.

Single-process only, which is enough for the prototype. Running several relay processes
would need a shared bus (e.g. PostgreSQL LISTEN/NOTIFY or Redis) behind the same interface.
"""

import asyncio
import uuid
from collections import defaultdict
from collections.abc import Iterable
from typing import Any, Protocol


class JsonSocket(Protocol):
    async def send_json(self, data: Any) -> None: ...


class Hub:
    def __init__(self) -> None:
        self._boxes: dict[uuid.UUID, set[JsonSocket]] = defaultdict(set)
        self._users: dict[uuid.UUID, set[JsonSocket]] = defaultdict(set)

    # boxes
    def add_box(self, device_id: uuid.UUID, ws: JsonSocket) -> None:
        self._boxes[device_id].add(ws)

    def remove_box(self, device_id: uuid.UUID, ws: JsonSocket) -> None:
        sockets = self._boxes.get(device_id)
        if sockets is not None:
            sockets.discard(ws)
            if not sockets:
                del self._boxes[device_id]

    def is_online(self, device_id: uuid.UUID) -> bool:
        return bool(self._boxes.get(device_id))

    async def send_box(self, device_id: uuid.UUID, payload: dict) -> bool:
        """Send to every connection of the box. True if at least one received it."""
        sockets = list(self._boxes.get(device_id, ()))
        results = await asyncio.gather(*(self._send(ws, payload) for ws in sockets))
        for ws, ok in zip(sockets, results, strict=True):
            if not ok:
                self.remove_box(device_id, ws)
        return any(results)

    # relatives
    def add_user(self, user_id: uuid.UUID, ws: JsonSocket) -> None:
        self._users[user_id].add(ws)

    def remove_user(self, user_id: uuid.UUID, ws: JsonSocket) -> None:
        sockets = self._users.get(user_id)
        if sockets is not None:
            sockets.discard(ws)
            if not sockets:
                del self._users[user_id]

    async def send_users(self, user_ids: Iterable[uuid.UUID], payload: dict) -> int:
        pairs = [(uid, ws) for uid in set(user_ids) for ws in list(self._users.get(uid, ()))]
        results = await asyncio.gather(*(self._send(ws, payload) for _, ws in pairs))
        for (uid, ws), ok in zip(pairs, results, strict=True):
            if not ok:
                self.remove_user(uid, ws)
        return sum(results)

    @staticmethod
    async def _send(ws: JsonSocket, payload: dict) -> bool:
        try:
            await ws.send_json(payload)
            return True
        except Exception:
            return False
