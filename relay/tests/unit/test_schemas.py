from datetime import date, time

import pytest
from pydantic import ValidationError

from app.schemas import (
    MESSAGE_MAX_LEN,
    BoxEvent,
    LinkIn,
    MessageIn,
    RegisterIn,
    ReminderIn,
    SettingsIn,
)

VALID_SETTINGS = {
    "sleep_start": "22:00",
    "sleep_end": "07:00",
    "inactivity_threshold_hours": 12,
    "max_initiatives_per_day": 6,
    "tts_speed": 0.9,
}


class TestMessage:
    def test_strips_whitespace(self):
        assert MessageIn(text="  Bonjour  ").text == "Bonjour"

    @pytest.mark.parametrize("text", ["", "   "])
    def test_rejects_empty(self, text):
        with pytest.raises(ValidationError):
            MessageIn(text=text)

    def test_length_limit(self):
        MessageIn(text="a" * MESSAGE_MAX_LEN)
        with pytest.raises(ValidationError):
            MessageIn(text="a" * (MESSAGE_MAX_LEN + 1))


class TestReminder:
    def test_repeating(self):
        r = ReminderIn(label="Cachet", at_time="12:00", days=[3, 0, 3])
        assert r.days == [0, 3]
        assert r.on_date is None

    def test_one_off(self):
        r = ReminderIn(label="Kiné", at_time="15:00", on_date="2027-01-05")
        assert r.on_date == date(2027, 1, 5)

    def test_seconds_are_dropped(self):
        assert ReminderIn(label="x", at_time="08:30:45", days=[1]).at_time == time(8, 30)

    def test_needs_a_schedule(self):
        with pytest.raises(ValidationError, match="at least one day or a date"):
            ReminderIn(label="x", at_time="12:00")

    def test_not_both_date_and_days(self):
        with pytest.raises(ValidationError, match="either one-off"):
            ReminderIn(label="x", at_time="12:00", days=[1], on_date="2027-01-05")

    @pytest.mark.parametrize("day", [-1, 7])
    def test_day_range(self, day):
        with pytest.raises(ValidationError):
            ReminderIn(label="x", at_time="12:00", days=[day])

    def test_label_required(self):
        with pytest.raises(ValidationError):
            ReminderIn(label="  ", at_time="12:00", days=[1])


class TestSettings:
    def test_valid(self):
        s = SettingsIn(**VALID_SETTINGS)
        assert s.sleep_start == time(22, 0)

    @pytest.mark.parametrize(
        "field,value",
        [
            ("inactivity_threshold_hours", 0),
            ("inactivity_threshold_hours", 73),
            ("max_initiatives_per_day", -1),
            ("max_initiatives_per_day", 21),
            ("tts_speed", 0.4),
            ("tts_speed", 1.6),
        ],
    )
    def test_ranges(self, field, value):
        with pytest.raises(ValidationError):
            SettingsIn(**{**VALID_SETTINGS, field: value})

    def test_sleep_window_must_not_be_empty(self):
        with pytest.raises(ValidationError):
            SettingsIn(**{**VALID_SETTINGS, "sleep_end": "22:00"})


class TestAuthInputs:
    def test_password_min_length(self):
        with pytest.raises(ValidationError):
            RegisterIn(email="a@example.com", password="short", display_name="A")

    def test_bad_email(self):
        with pytest.raises(ValidationError):
            RegisterIn(email="not-an-email", password="longenough", display_name="A")

    def test_pairing_code_normalised(self):
        assert LinkIn(pairing_code=" abc234 ").pairing_code == "ABC234"


class TestBoxEvents:
    from pydantic import TypeAdapter

    adapter = TypeAdapter(BoxEvent)

    def test_ack(self):
        ev = self.adapter.validate_python(
            {"type": "ack", "message_id": "3a96f48c-2970-4abf-a64e-35a1c7fcc34c", "status": "read"}
        )
        assert ev.status == "read"

    def test_alert(self):
        ev = self.adapter.validate_python({"type": "alert", "kind": "emergency", "text": "Aide"})
        assert ev.kind == "emergency"

    @pytest.mark.parametrize(
        "raw",
        [
            {"type": "ack", "message_id": "nope", "status": "read"},
            {"type": "ack", "message_id": "3a96f48c-2970-4abf-a64e-35a1c7fcc34c", "status": "sent"},
            {"type": "alert", "kind": "fire"},
            {"type": "unknown"},
            {},
        ],
    )
    def test_invalid(self, raw):
        with pytest.raises(ValidationError):
            self.adapter.validate_python(raw)
