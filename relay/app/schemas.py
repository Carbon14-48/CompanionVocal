"""Request/response models. Validation errors are returned as stable error codes
(see app.errors) so the web page can translate them into French or English."""

import uuid
from datetime import date, datetime, time
from typing import Annotated, Literal, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.models import AlertKind, MessageStatus, Role

MESSAGE_MAX_LEN = 1000
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- auth -------------------------------------------------------------------


class RegisterIn(BaseModel):
    email: EmailStr
    password: Annotated[str, Field(min_length=8, max_length=128)]
    display_name: Name


class LoginIn(BaseModel):
    email: EmailStr
    password: Annotated[str, Field(max_length=128)]


class UserOut(ORM):
    id: uuid.UUID
    email: str
    display_name: str


class TokenOut(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user: UserOut


# --- devices ----------------------------------------------------------------


class LinkIn(BaseModel):
    pairing_code: Annotated[
        str, StringConstraints(strip_whitespace=True, to_upper=True, min_length=4, max_length=12)
    ]


class DeviceOut(BaseModel):
    id: uuid.UUID
    name: str
    senior_first_name: str
    pairing_code: str
    role: Role
    online: bool
    unacknowledged_alerts: int


# --- messages ---------------------------------------------------------------


class MessageIn(BaseModel):
    text: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MESSAGE_MAX_LEN)
    ]


class MessageOut(ORM):
    id: uuid.UUID
    device_id: uuid.UUID
    author_id: uuid.UUID | None
    author_name: str | None = None
    text: str
    status: MessageStatus
    created_at: datetime
    delivered_at: datetime | None
    read_at: datetime | None

    @model_validator(mode="before")
    @classmethod
    def _author_name(cls, data):
        author = getattr(data, "author", None)
        if author is not None:
            return {
                **{k: getattr(data, k) for k in cls.model_fields if hasattr(data, k)},
                "author_name": author.display_name,
            }
        return data


# --- reminders --------------------------------------------------------------


class ReminderBase(BaseModel):
    label: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    at_time: time
    days: list[int] = []
    on_date: date | None = None
    active: bool = True

    @field_validator("at_time")
    @classmethod
    def _minutes_only(cls, v: time) -> time:
        return v.replace(second=0, microsecond=0, tzinfo=None)

    @field_validator("days")
    @classmethod
    def _days(cls, v: list[int]) -> list[int]:
        if any(d < 0 or d > 6 for d in v):
            raise ValueError("days must be between 0 (Monday) and 6 (Sunday)")
        return sorted(set(v))

    @model_validator(mode="after")
    def _schedule(self) -> Self:
        if self.on_date is not None and self.days:
            raise ValueError("a reminder is either one-off (on_date) or repeating (days)")
        if self.on_date is None and not self.days:
            raise ValueError("choose at least one day or a date")
        return self


class ReminderIn(ReminderBase):
    pass


class ReminderPatch(BaseModel):
    label: (
        Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
        | None
    ) = None
    at_time: time | None = None
    days: list[int] | None = None
    on_date: date | None = None
    active: bool | None = None


class ReminderOut(ORM):
    id: uuid.UUID
    device_id: uuid.UUID
    author_id: uuid.UUID | None
    label: str
    at_time: time
    days: list[int]
    on_date: date | None
    active: bool
    created_at: datetime


# --- settings ---------------------------------------------------------------


class SettingsIn(BaseModel):
    sleep_start: time
    sleep_end: time
    inactivity_threshold_hours: Annotated[int, Field(ge=1, le=72)]
    max_initiatives_per_day: Annotated[int, Field(ge=0, le=20)]
    tts_speed: Annotated[float, Field(ge=0.5, le=1.5)]

    @field_validator("sleep_start", "sleep_end")
    @classmethod
    def _minutes_only(cls, v: time) -> time:
        return v.replace(second=0, microsecond=0, tzinfo=None)

    @model_validator(mode="after")
    def _distinct(self) -> Self:
        if self.sleep_start == self.sleep_end:
            raise ValueError("sleep_start and sleep_end must differ")
        return self


class SettingsOut(SettingsIn, ORM):
    updated_at: datetime | None = None


# --- alerts -----------------------------------------------------------------


class AlertOut(ORM):
    id: uuid.UUID
    device_id: uuid.UUID
    kind: AlertKind
    text: str
    created_at: datetime
    acknowledged_by: uuid.UUID | None
    acknowledged_by_name: str | None = None
    acknowledged_at: datetime | None

    @model_validator(mode="before")
    @classmethod
    def _ack_name(cls, data):
        who = getattr(data, "acknowledger", None)
        if who is not None:
            return {
                **{k: getattr(data, k) for k in cls.model_fields if hasattr(data, k)},
                "acknowledged_by_name": who.display_name,
            }
        return data


# --- box websocket messages (box -> relay) ----------------------------------


class BoxAck(BaseModel):
    type: Literal["ack"]
    message_id: uuid.UUID
    status: Literal["delivered", "read"]


class BoxAlert(BaseModel):
    type: Literal["alert"]
    kind: AlertKind
    text: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""


class BoxPing(BaseModel):
    type: Literal["ping"]


BoxEvent = Annotated[BoxAck | BoxAlert | BoxPing, Field(discriminator="type")]
