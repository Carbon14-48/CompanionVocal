"""Pretends to be the Raspberry Pi box: connects to /ws/box like the real one will.

Listen mode (default): prints every event, acknowledges each message as "delivered",
then as "read" after --read-delay seconds (as if the senior said "oui, lisez-le").

    uv run python scripts/fake_box.py TOKEN [--url ws://localhost:8000/ws/box]
        [--read-delay 1] [--no-read] [--log events.jsonl]

One-shot alert (connects, raises an alert, exits):

    uv run python scripts/fake_box.py TOKEN --alert emergency "Jeanne dit être tombée"
"""

import argparse
import asyncio
import json
import sys
from pathlib import Path

import websockets


def _log(path: Path | None, event: dict) -> None:
    print(json.dumps(event, ensure_ascii=False), flush=True)
    if path:
        with path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(event, ensure_ascii=False) + "\n")


async def listen(url: str, token: str, read_delay: float, read: bool, log: Path | None) -> None:
    headers = {"Authorization": f"Bearer {token}"}
    async for ws in websockets.connect(url, additional_headers=headers):
        try:
            async for raw in ws:
                event = json.loads(raw)
                _log(log, event)
                if event.get("type") == "message":
                    await ws.send(
                        json.dumps(
                            {"type": "ack", "message_id": event["id"], "status": "delivered"}
                        )
                    )
                    if read:
                        asyncio.create_task(_read_later(ws, event["id"], read_delay))
        except websockets.ConnectionClosed as e:
            if e.rcvd and e.rcvd.code == 4401:
                sys.exit("Jeton refusé par le relais (4401).")
            continue  # reconnect, like the real box


async def _read_later(ws, message_id: str, delay: float) -> None:
    await asyncio.sleep(delay)
    try:
        await ws.send(json.dumps({"type": "ack", "message_id": message_id, "status": "read"}))
    except websockets.ConnectionClosed:
        pass


async def send_alert(url: str, token: str, kind: str, text: str) -> None:
    headers = {"Authorization": f"Bearer {token}"}
    async with websockets.connect(url, additional_headers=headers) as ws:
        await ws.send(json.dumps({"type": "alert", "kind": kind, "text": text}))
        async for raw in ws:
            event = json.loads(raw)
            if event.get("type") == "alert_received":
                print(json.dumps(event))
                return


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawTextHelpFormatter
    )
    parser.add_argument("token")
    parser.add_argument("--url", default="ws://localhost:8000/ws/box")
    parser.add_argument("--read-delay", type=float, default=1.0)
    parser.add_argument("--no-read", action="store_true", help="only acknowledge 'delivered'")
    parser.add_argument("--log", type=Path, help="append received events to this JSONL file")
    parser.add_argument("--alert", nargs=2, metavar=("KIND", "TEXT"))
    args = parser.parse_args()
    try:
        if args.alert:
            asyncio.run(send_alert(args.url, args.token, *args.alert))
        else:
            asyncio.run(listen(args.url, args.token, args.read_delay, not args.no_read, args.log))
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
