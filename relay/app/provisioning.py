"""Creating boxes (used by scripts/create_device.py and the tests)."""

from sqlalchemy import select

from app.auth import hash_device_token, new_device_token, new_pairing_code
from app.db import make_engine, make_sessionmaker
from app.models import Device, DeviceSettings


async def create_device(senior_first_name: str, name: str | None, database_url: str) -> dict:
    engine = make_engine(database_url)
    try:
        async with make_sessionmaker(engine)() as session:
            while True:
                code = new_pairing_code()
                taken = await session.scalar(select(Device.id).where(Device.pairing_code == code))
                if not taken:
                    break
            token = new_device_token()
            device = Device(
                name=name or f"Boîtier de {senior_first_name}",
                senior_first_name=senior_first_name,
                token_hash=hash_device_token(token),
                pairing_code=code,
            )
            session.add(device)
            await session.flush()
            session.add(DeviceSettings(device_id=device.id))
            await session.commit()
            return {
                "device_id": str(device.id),
                "name": device.name,
                "token": token,
                "pairing_code": code,
            }
    finally:
        await engine.dispose()
