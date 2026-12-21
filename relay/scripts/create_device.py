"""Register a new box and print its secret token (for the Pi) and pairing code (for relatives).

uv run python scripts/create_device.py "Jeanne" [--name "Boîtier de Jeanne"] [--json]
"""

import argparse
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import get_settings  # noqa: E402
from app.provisioning import create_device  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("senior_first_name")
    parser.add_argument("--name")
    parser.add_argument("--json", action="store_true", help="print JSON only")
    parser.add_argument("--database-url", default=get_settings().database_url)
    args = parser.parse_args()
    info = asyncio.run(create_device(args.senior_first_name, args.name, args.database_url))
    if args.json:
        print(json.dumps(info))
    else:
        print(f"Boîtier créé : {info['name']} ({info['device_id']})")
        print(f"  Code d'association (à donner aux proches) : {info['pairing_code']}")
        print(f"  Jeton du boîtier (secret, à mettre sur le Pi) : {info['token']}")


if __name__ == "__main__":
    main()
