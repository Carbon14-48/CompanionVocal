from fastapi import APIRouter
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.auth import (
    CurrentUser,
    Session,
    create_access_token,
    hash_password,
    verify_password_or_dummy,
)
from app.errors import ApiError
from app.models import User
from app.schemas import LoginIn, RegisterIn, TokenOut, UserOut

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _token(user: User) -> TokenOut:
    return TokenOut(access_token=create_access_token(user.id), user=UserOut.model_validate(user))


@router.post("/register", status_code=201)
async def register(body: RegisterIn, session: Session) -> TokenOut:
    email = body.email.lower()
    exists = await session.scalar(select(func.count()).where(User.email == email))
    if exists:
        raise ApiError(409, "email_taken")
    user = User(
        email=email, password_hash=hash_password(body.password), display_name=body.display_name
    )
    session.add(user)
    try:
        await session.commit()
    except IntegrityError as e:  # concurrent registration with the same email
        await session.rollback()
        raise ApiError(409, "email_taken") from e
    return _token(user)


@router.post("/login")
async def login(body: LoginIn, session: Session) -> TokenOut:
    user = await session.scalar(select(User).where(User.email == body.email.lower()))
    if not verify_password_or_dummy(body.password, user.password_hash if user else None):
        raise ApiError(401, "invalid_credentials")
    assert user is not None
    return _token(user)


@router.get("/me")
async def me(user: CurrentUser) -> UserOut:
    return UserOut.model_validate(user)
