import uuid
from datetime import UTC, datetime, timedelta

import jwt
import pytest

from app.auth import (
    PAIRING_ALPHABET,
    create_access_token,
    decode_access_token,
    hash_device_token,
    hash_password,
    new_device_token,
    new_pairing_code,
    verify_password,
    verify_password_or_dummy,
)
from app.config import get_settings
from app.errors import ApiError


def test_password_hash_roundtrip():
    hashed = hash_password("motdepasse1")
    assert hashed != "motdepasse1"
    assert verify_password("motdepasse1", hashed)
    assert not verify_password("mauvais", hashed)


def test_password_hashes_are_salted():
    assert hash_password("same-password") != hash_password("same-password")


def test_verify_handles_garbage_hash():
    assert not verify_password("x", "not-a-bcrypt-hash")


def test_verify_or_dummy_rejects_missing_user():
    assert not verify_password_or_dummy("anything", None)


def test_access_token_roundtrip():
    user_id = uuid.uuid4()
    assert decode_access_token(create_access_token(user_id)) == user_id


def test_expired_token_is_rejected():
    past = datetime.now(UTC) - timedelta(days=2)
    token = create_access_token(uuid.uuid4(), now=past)
    with pytest.raises(ApiError) as err:
        decode_access_token(token)
    assert err.value.code == "token_expired"


@pytest.mark.parametrize(
    "token",
    [
        "garbage",
        jwt.encode(
            {"sub": str(uuid.uuid4()), "typ": "access"},
            "a-different-secret-that-is-long-enough!",
            algorithm="HS256",
        ),
        jwt.encode({"sub": "not-a-uuid", "typ": "access"}, get_settings().jwt_secret, "HS256"),
        jwt.encode(
            {"sub": str(uuid.uuid4()), "typ": "refresh"}, get_settings().jwt_secret, "HS256"
        ),
    ],
    ids=["garbage", "wrong-secret", "bad-subject", "wrong-type"],
)
def test_invalid_tokens_are_rejected(token):
    with pytest.raises(ApiError) as err:
        decode_access_token(token)
    assert err.value.code == "invalid_token"
    assert err.value.status == 401


def test_device_tokens_are_random_and_hashed():
    a, b = new_device_token(), new_device_token()
    assert a != b and len(a) >= 40
    assert hash_device_token(a) == hash_device_token(a)
    assert hash_device_token(a) != hash_device_token(b)
    assert len(hash_device_token(a)) == 64


def test_pairing_code_uses_unambiguous_alphabet():
    for _ in range(50):
        code = new_pairing_code()
        assert len(code) == 6
        assert set(code) <= set(PAIRING_ALPHABET)
    assert not set("0O1IL") & set(PAIRING_ALPHABET)
