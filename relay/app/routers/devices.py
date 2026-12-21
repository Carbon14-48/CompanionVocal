from fastapi import APIRouter, Request
from sqlalchemy import delete, func, select

from app.auth import CurrentUser, MemberDevice, OwnerDevice, Session
from app.errors import ApiError
from app.events import hub_of
from app.models import Alert, Device, DeviceMember, Message, Reminder, Role
from app.schemas import DeviceOut, LinkIn

router = APIRouter(prefix="/api/devices", tags=["devices"])


async def _device_out(request: Request, session: Session, device: Device, role: Role) -> DeviceOut:
    pending = await session.scalar(
        select(func.count())
        .select_from(Alert)
        .where(Alert.device_id == device.id, Alert.acknowledged_at.is_(None))
    )
    return DeviceOut(
        id=device.id,
        name=device.name,
        senior_first_name=device.senior_first_name,
        pairing_code=device.pairing_code,
        role=role,
        online=hub_of(request).is_online(device.id),
        unacknowledged_alerts=pending or 0,
    )


@router.get("")
async def list_devices(request: Request, session: Session, user: CurrentUser) -> list[DeviceOut]:
    rows = await session.execute(
        select(Device, DeviceMember.role)
        .join(DeviceMember, DeviceMember.device_id == Device.id)
        .where(DeviceMember.user_id == user.id)
        .order_by(DeviceMember.created_at)
    )
    return [await _device_out(request, session, d, role) for d, role in rows.all()]


@router.post("/link", status_code=201)
async def link_device(
    body: LinkIn, request: Request, session: Session, user: CurrentUser
) -> DeviceOut:
    device = await session.scalar(select(Device).where(Device.pairing_code == body.pairing_code))
    if device is None:
        raise ApiError(404, "invalid_pairing_code")
    existing = await session.get(DeviceMember, (user.id, device.id))
    if existing is not None:
        raise ApiError(409, "already_linked")
    has_members = await session.scalar(
        select(func.count()).where(DeviceMember.device_id == device.id)
    )
    role = Role.member if has_members else Role.owner
    session.add(DeviceMember(user_id=user.id, device_id=device.id, role=role))
    await session.commit()
    return await _device_out(request, session, device, role)


@router.get("/{device_id}")
async def get_device(
    device: MemberDevice, request: Request, session: Session, user: CurrentUser
) -> DeviceOut:
    member = await session.get(DeviceMember, (user.id, device.id))
    assert member is not None
    return await _device_out(request, session, device, member.role)


@router.delete("/{device_id}/link", status_code=204)
async def unlink_device(device: MemberDevice, session: Session, user: CurrentUser) -> None:
    await session.execute(
        delete(DeviceMember).where(
            DeviceMember.device_id == device.id, DeviceMember.user_id == user.id
        )
    )
    await session.commit()


@router.delete("/{device_id}/data", status_code=204)
async def erase_device_data(device: OwnerDevice, session: Session) -> None:
    """Right to erasure (RGPD): removes messages, reminders and alerts of this box."""
    for model in (Message, Reminder, Alert):
        await session.execute(delete(model).where(model.device_id == device.id))
    await session.commit()
