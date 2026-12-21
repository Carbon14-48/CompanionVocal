import uuid

from fastapi import APIRouter, Request
from pydantic import ValidationError
from sqlalchemy import select

from app.auth import CurrentUser, MemberDevice, Session
from app.errors import ApiError, not_found
from app.events import box_reminder_delete, box_reminder_upsert, hub_of
from app.models import Reminder
from app.schemas import ReminderIn, ReminderOut, ReminderPatch

router = APIRouter(prefix="/api/devices/{device_id}/reminders", tags=["reminders"])


async def _get(session: Session, device_id: uuid.UUID, reminder_id: uuid.UUID) -> Reminder:
    reminder = await session.get(Reminder, reminder_id)
    if reminder is None or reminder.device_id != device_id:
        raise not_found()
    return reminder


@router.get("")
async def list_reminders(device: MemberDevice, session: Session) -> list[ReminderOut]:
    rows = await session.scalars(
        select(Reminder)
        .where(Reminder.device_id == device.id)
        .order_by(Reminder.at_time, Reminder.created_at)
    )
    return [ReminderOut.model_validate(r) for r in rows]


@router.post("", status_code=201)
async def create_reminder(
    body: ReminderIn, device: MemberDevice, request: Request, session: Session, user: CurrentUser
) -> ReminderOut:
    reminder = Reminder(device_id=device.id, author_id=user.id, **body.model_dump())
    session.add(reminder)
    await session.commit()
    await session.refresh(reminder)
    await hub_of(request).send_box(device.id, box_reminder_upsert(reminder))
    return ReminderOut.model_validate(reminder)


@router.patch("/{reminder_id}")
async def update_reminder(
    reminder_id: uuid.UUID,
    body: ReminderPatch,
    device: MemberDevice,
    request: Request,
    session: Session,
) -> ReminderOut:
    reminder = await _get(session, device.id, reminder_id)
    current = ReminderOut.model_validate(reminder).model_dump(
        include={"label", "at_time", "days", "on_date", "active"}
    )
    changes = body.model_dump(exclude_unset=True)
    # Switching between one-off and repeating: setting one side clears the other.
    if changes.get("on_date") is not None and "days" not in changes:
        changes["days"] = []
    if changes.get("days") and "on_date" not in changes:
        changes["on_date"] = None
    try:
        merged = ReminderIn.model_validate({**current, **changes})
    except ValidationError as e:
        raise ApiError(422, "invalid_reminder") from e
    for key, value in merged.model_dump().items():
        setattr(reminder, key, value)
    await session.commit()
    await session.refresh(reminder)
    await hub_of(request).send_box(device.id, box_reminder_upsert(reminder))
    return ReminderOut.model_validate(reminder)


@router.delete("/{reminder_id}", status_code=204)
async def delete_reminder(
    reminder_id: uuid.UUID, device: MemberDevice, request: Request, session: Session
) -> None:
    reminder = await _get(session, device.id, reminder_id)
    await session.delete(reminder)
    await session.commit()
    await hub_of(request).send_box(device.id, box_reminder_delete(reminder_id))
