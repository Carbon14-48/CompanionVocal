import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated

import bcrypt
import jwt
from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.db import get_session
from app.errors import ApiError, not_found
from app.models import Device, DeviceMember, Role, User

# Unambiguous characters for codes read aloud or typed on a phone (no 0/O, 1/I/L).
PAIRING_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


# --- passwords --------------------------------------------------------------


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode(), hashed.encode())
    except ValueError:
        return False


# A real hash, so login takes the same time whether or not the email exists.
_DUMMY_HASH = hash_password("timing-equaliser")


def verify_password_or_dummy(password: str, hashed: str | None) -> bool:
    if hashed is None:
        verify_password(password, _DUMMY_HASH)
        return False
    return verify_password(password, hashed)


# --- JWT for relatives ------------------------------------------------------


def create_access_token(user_id: uuid.UUID, *, now: datetime | None = None) -> str:
    s = get_settings()
    now = now or datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "iat": now,
        "exp": now + timedelta(minutes=s.jwt_expire_minutes),
        "typ": "access",
    }
    return jwt.encode(payload, s.jwt_secret, algorithm=s.jwt_algorithm)


def decode_access_token(token: str) -> uuid.UUID:
    s = get_settings()
    try:
        payload = jwt.decode(token, s.jwt_secret, algorithms=[s.jwt_algorithm])
        if payload.get("typ") != "access":
            raise ApiError(401, "invalid_token")
        return uuid.UUID(payload["sub"])
    except jwt.ExpiredSignatureError as e:
        raise ApiError(401, "token_expired") from e
    except (jwt.InvalidTokenError, KeyError, ValueError) as e:
        raise ApiError(401, "invalid_token") from e


# --- device tokens ----------------------------------------------------------


def new_device_token() -> str:
    return secrets.token_urlsafe(32)


def hash_device_token(token: str) -> str:
    # Device tokens are 256-bit random values, so a fast hash is enough.
    return hashlib.sha256(token.encode()).hexdigest()


def new_pairing_code(length: int = 6) -> str:
    return "".join(secrets.choice(PAIRING_ALPHABET) for _ in range(length))


# --- dependencies -----------------------------------------------------------

Session = Annotated[AsyncSession, Depends(get_session)]


def bearer_token(request: Request) -> str:
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise ApiError(401, "not_authenticated")
    return token


async def current_user(request: Request, session: Session) -> User:
    user_id = decode_access_token(bearer_token(request))
    user = await session.get(User, user_id)
    if user is None:
        raise ApiError(401, "invalid_token")
    return user


CurrentUser = Annotated[User, Depends(current_user)]


async def membership(
    device_id: uuid.UUID, session: AsyncSession, user: User
) -> tuple[Device, DeviceMember]:
    """The device and the user's membership. 404 (not 403) when the user is not a member,
    so other people's box ids are not revealed."""
    row = (
        await session.execute(
            select(Device, DeviceMember)
            .join(DeviceMember, DeviceMember.device_id == Device.id)
            .where(Device.id == device_id, DeviceMember.user_id == user.id)
        )
    ).first()
    if row is None:
        raise not_found()
    return row[0], row[1]


async def member_device(device_id: uuid.UUID, session: Session, user: CurrentUser) -> Device:
    device, _ = await membership(device_id, session, user)
    return device


async def owner_device(device_id: uuid.UUID, session: Session, user: CurrentUser) -> Device:
    device, member = await membership(device_id, session, user)
    if member.role != Role.owner:
        raise ApiError(403, "owner_only")
    return device


MemberDevice = Annotated[Device, Depends(member_device)]
OwnerDevice = Annotated[Device, Depends(owner_device)]
