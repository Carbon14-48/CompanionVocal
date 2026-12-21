import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Query, Request
from sqlalchemy import select

from app.auth import CurrentUser, MemberDevice, Session
from app.errors import not_found
from app.events import hub_of, notify_members, page_alert_ack
from app.models import Alert
from app.schemas import AlertOut

router = APIRouter(prefix="/api/devices/{device_id}/alerts", tags=["alerts"])


@router.get("")
async def list_alerts(
    device: MemberDevice, session: Session, limit: int = Query(100, ge=1, le=500)
) -> list[AlertOut]:
    rows = await session.scalars(
        select(Alert)
        .where(Alert.device_id == device.id)
        .order_by(Alert.created_at.desc())
        .limit(limit)
    )
    return [AlertOut.model_validate(a) for a in rows]


@router.post("/{alert_id}/ack")
async def acknowledge_alert(
    alert_id: uuid.UUID,
    device: MemberDevice,
    request: Request,
    session: Session,
    user: CurrentUser,
) -> AlertOut:
    alert = await session.get(Alert, alert_id)
    if alert is None or alert.device_id != device.id:
        raise not_found()
    if alert.acknowledged_at is None:
        alert.acknowledged_at = datetime.now(UTC)
        alert.acknowledged_by = user.id
        await session.commit()
        await session.refresh(alert, ["acknowledger"])
        await notify_members(hub_of(request), session, device.id, page_alert_ack(alert))
    return AlertOut.model_validate(alert)
