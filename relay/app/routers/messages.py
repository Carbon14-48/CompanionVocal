from fastapi import APIRouter, Query, Request
from sqlalchemy import select

from app.auth import CurrentUser, MemberDevice, Session
from app.events import box_message, hub_of, notify_members, page_message_new
from app.models import Message
from app.schemas import MessageIn, MessageOut

router = APIRouter(prefix="/api/devices/{device_id}/messages", tags=["messages"])


@router.get("")
async def list_messages(
    device: MemberDevice, session: Session, limit: int = Query(100, ge=1, le=500)
) -> list[MessageOut]:
    rows = await session.scalars(
        select(Message)
        .where(Message.device_id == device.id)
        .order_by(Message.created_at.desc(), Message.id)
        .limit(limit)
    )
    return [MessageOut.model_validate(m) for m in reversed(list(rows))]


@router.post("", status_code=201)
async def send_message(
    body: MessageIn, device: MemberDevice, request: Request, session: Session, user: CurrentUser
) -> MessageOut:
    message = Message(device_id=device.id, author_id=user.id, text=body.text)
    session.add(message)
    await session.commit()
    await session.refresh(message, ["author", "created_at"])
    hub = hub_of(request)
    # Pushed right away if the box is connected; otherwise sent when it reconnects.
    await hub.send_box(device.id, box_message(message))
    await notify_members(hub, session, device.id, page_message_new(message))
    return MessageOut.model_validate(message)
