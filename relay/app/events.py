"""Builds the JSON events pushed over WebSockets, and fans them out to boxes and relatives."""

import uuid

from fastapi.encoders import jsonable_encoder
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.requests import HTTPConnection

from app.hub import Hub
from app.models import DeviceMember, DeviceSettings, Message, Reminder
from app.schemas import AlertOut, MessageOut, ReminderOut, SettingsOut


def hub_of(conn: HTTPConnection) -> Hub:
    return conn.app.state.hub


def encode(payload: dict) -> dict:
    return jsonable_encoder(payload)


# --- relay -> box -----------------------------------------------------------


def box_message(m: Message) -> dict:
    out = MessageOut.model_validate(m).model_dump(
        mode="json", include={"id", "author_name", "text", "created_at"}
    )
    return {"type": "message", **out}


def box_reminder_upsert(r: Reminder) -> dict:
    return encode({"type": "reminder_upsert", "reminder": ReminderOut.model_validate(r)})


def box_reminder_delete(reminder_id: uuid.UUID) -> dict:
    return encode({"type": "reminder_delete", "id": reminder_id})


def box_settings(s: DeviceSettings) -> dict:
    return encode({"type": "settings", "settings": SettingsOut.model_validate(s)})


# --- relay -> relatives -----------------------------------------------------


def page_message_new(m: Message) -> dict:
    return encode({"type": "message_new", "message": MessageOut.model_validate(m)})


def page_message_status(m: Message) -> dict:
    return encode({"type": "message_status", "message": MessageOut.model_validate(m)})


def page_alert(alert) -> dict:
    return encode({"type": "alert", "alert": AlertOut.model_validate(alert)})


def page_alert_ack(alert) -> dict:
    return encode({"type": "alert_ack", "alert": AlertOut.model_validate(alert)})


def page_box_status(device_id: uuid.UUID, online: bool) -> dict:
    return encode({"type": "box_status", "device_id": device_id, "online": online})


async def member_ids(session: AsyncSession, device_id: uuid.UUID) -> list[uuid.UUID]:
    rows = await session.scalars(
        select(DeviceMember.user_id).where(DeviceMember.device_id == device_id)
    )
    return list(rows)


async def notify_members(
    hub: Hub, session: AsyncSession, device_id: uuid.UUID, payload: dict
) -> None:
    await hub.send_users(await member_ids(session, device_id), payload)
