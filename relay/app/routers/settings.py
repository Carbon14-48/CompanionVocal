import uuid

from fastapi import APIRouter, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import MemberDevice, Session
from app.events import box_settings, hub_of
from app.models import DeviceSettings
from app.schemas import SettingsIn, SettingsOut

router = APIRouter(prefix="/api/devices/{device_id}/settings", tags=["settings"])


async def get_or_create_settings(session: AsyncSession, device_id: uuid.UUID) -> DeviceSettings:
    settings = await session.get(DeviceSettings, device_id)
    if settings is None:
        settings = DeviceSettings(device_id=device_id)
        session.add(settings)
        await session.commit()
        await session.refresh(settings)
    return settings


@router.get("")
async def get_settings(device: MemberDevice, session: Session) -> SettingsOut:
    return SettingsOut.model_validate(await get_or_create_settings(session, device.id))


@router.put("")
async def put_settings(
    body: SettingsIn, device: MemberDevice, request: Request, session: Session
) -> SettingsOut:
    settings = await get_or_create_settings(session, device.id)
    for key, value in body.model_dump().items():
        setattr(settings, key, value)
    await session.commit()
    await session.refresh(settings)
    await hub_of(request).send_box(device.id, box_settings(settings))
    return SettingsOut.model_validate(settings)
