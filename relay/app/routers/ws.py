"""WebSockets. See relay/PROTOCOL.md for the message formats."""

import uuid
from datetime import UTC, datetime

import anyio
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import TypeAdapter, ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import decode_access_token, hash_device_token
from app.db import sessionmaker_of
from app.errors import ApiError
from app.events import (
    box_message,
    encode,
    hub_of,
    notify_members,
    page_alert,
    page_box_status,
    page_message_status,
)
from app.models import Alert, Device, Message, MessageStatus, Reminder, User
from app.routers.settings import get_or_create_settings
from app.schemas import BoxAck, BoxAlert, BoxEvent, BoxPing, ReminderOut, SettingsOut

router = APIRouter(tags=["websockets"])

CLOSE_UNAUTHORIZED = 4401
_box_event = TypeAdapter(BoxEvent)
_STATUS_ORDER = {MessageStatus.sent: 0, MessageStatus.delivered: 1, MessageStatus.read: 2}


# --- box --------------------------------------------------------------------


async def _device_from_token(session: AsyncSession, ws: WebSocket) -> Device | None:
    scheme, _, token = ws.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        return None
    return await session.scalar(select(Device).where(Device.token_hash == hash_device_token(token)))


async def _sync_payloads(session: AsyncSession, device_id: uuid.UUID) -> list[dict]:
    settings = await get_or_create_settings(session, device_id)
    reminders = await session.scalars(select(Reminder).where(Reminder.device_id == device_id))
    pending = await session.scalars(
        select(Message)
        .where(Message.device_id == device_id, Message.status == MessageStatus.sent)
        .order_by(Message.created_at)
    )
    sync = encode(
        {
            "type": "sync",
            "settings": SettingsOut.model_validate(settings),
            "reminders": [ReminderOut.model_validate(r) for r in reminders],
        }
    )
    return [sync, *(box_message(m) for m in pending)]


async def _handle_ack(ws: WebSocket, session: AsyncSession, device_id: uuid.UUID, ev: BoxAck):
    message = await session.get(Message, ev.message_id)
    if message is None or message.device_id != device_id:
        await ws.send_json({"type": "error", "code": "unknown_message"})
        return
    new = MessageStatus(ev.status)
    if _STATUS_ORDER[new] <= _STATUS_ORDER[message.status]:
        return  # duplicate or out-of-order ack: status never goes backwards
    now = datetime.now(UTC)
    message.status = new
    message.delivered_at = message.delivered_at or now
    if new == MessageStatus.read:
        message.read_at = now
    await session.commit()
    await session.refresh(message, ["author"])
    await notify_members(hub_of(ws), session, device_id, page_message_status(message))


async def _handle_alert(ws: WebSocket, session: AsyncSession, device_id: uuid.UUID, ev: BoxAlert):
    alert = Alert(device_id=device_id, kind=ev.kind, text=ev.text)
    session.add(alert)
    await session.commit()
    await session.refresh(alert)
    await notify_members(hub_of(ws), session, device_id, page_alert(alert))
    await ws.send_json(encode({"type": "alert_received", "id": alert.id}))


@router.websocket("/ws/box")
async def box_socket(ws: WebSocket) -> None:
    sessions = sessionmaker_of(ws)
    hub = hub_of(ws)
    async with sessions() as session:
        device = await _device_from_token(session, ws)
        if device is None:
            await ws.accept()
            await ws.close(code=CLOSE_UNAUTHORIZED, reason="invalid device token")
            return
        device_id = device.id
        await ws.accept()
        for payload in await _sync_payloads(session, device_id):
            await ws.send_json(payload)
        was_online = hub.is_online(device_id)
        hub.add_box(device_id, ws)
        if not was_online:
            await notify_members(hub, session, device_id, page_box_status(device_id, True))

    try:
        while True:
            raw = await ws.receive_json()
            try:
                event = _box_event.validate_python(raw)
            except ValidationError:
                await ws.send_json({"type": "error", "code": "invalid_event"})
                continue
            if isinstance(event, BoxPing):
                await ws.send_json({"type": "pong"})
                continue
            async with sessions() as session:
                if isinstance(event, BoxAck):
                    await _handle_ack(ws, session, device_id, event)
                elif isinstance(event, BoxAlert):
                    await _handle_alert(ws, session, device_id, event)
    except (WebSocketDisconnect, ValueError):  # ValueError: frame that is not JSON
        pass
    finally:
        hub.remove_box(device_id, ws)
        if not hub.is_online(device_id):
            # Shielded: the "offline" notice must go out even if this task is being cancelled.
            with anyio.CancelScope(shield=True):
                async with sessions() as session:
                    await notify_members(hub, session, device_id, page_box_status(device_id, False))


# --- relatives' page --------------------------------------------------------


@router.websocket("/ws/proche")
async def proche_socket(ws: WebSocket) -> None:
    # Browsers cannot set headers on WebSockets, so the JWT comes as a query parameter.
    token = ws.query_params.get("token", "")
    try:
        user_id = decode_access_token(token)
    except ApiError:
        user_id = None
    if user_id is not None:
        async with sessionmaker_of(ws)() as session:
            if await session.get(User, user_id) is None:
                user_id = None
    await ws.accept()
    if user_id is None:
        await ws.close(code=CLOSE_UNAUTHORIZED, reason="invalid token")
        return

    hub = hub_of(ws)
    hub.add_user(user_id, ws)
    try:
        while True:
            text = await ws.receive_text()
            if text == "ping":
                await ws.send_text("pong")
    except WebSocketDisconnect:
        pass
    finally:
        hub.remove_user(user_id, ws)
