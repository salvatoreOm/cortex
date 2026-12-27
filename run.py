"""Start the local database, apply migrations and serve Cortex."""

import os
import subprocess
import time

import uvicorn
from alembic import command
from alembic.config import Config
from sqlalchemy.engine import URL, make_url
from sqlalchemy.exc import ArgumentError

from app.core.config import get_settings


def start_database(url: URL) -> None:
    if (
        url.drivername != "postgresql+asyncpg"
        or url.host not in {"localhost", "127.0.0.1"}
        or url.port not in {None, 5432}
        or not all((url.username, url.password, url.database))
    ):
        raise SystemExit("Use a local DATABASE_URL as shown in .env.example.")

    env = dict(
        os.environ,
        POSTGRES_USER=url.username,
        POSTGRES_PASSWORD=url.password,
        POSTGRES_DB=url.database,
    )
    subprocess.run(["podman-compose", "up", "-d"], env=env, check=True)

    # PostgreSQL can still be initializing after the container starts.
    check = [
        "podman", "exec", "cortex-postgres", "pg_isready", "-q",
        "-h", "127.0.0.1", "-U", url.username, "-d", url.database,
    ]
    for _ in range(30):
        if subprocess.run(check).returncode == 0:
            return
        time.sleep(1)
    raise SystemExit("PostgreSQL did not start. Check podman logs cortex-postgres.")


def main() -> None:
    try:
        settings = get_settings()
        url = make_url(settings.database_url)
    except (ArgumentError, ValueError):
        raise SystemExit("Check DATABASE_URL in .env against .env.example.") from None

    azure = (
        settings.azure_ai_endpoint,
        settings.azure_ai_key,
        settings.azure_chat_deployment,
        settings.azure_embedding_deployment,
    )
    if not all(azure):
        raise SystemExit("Set all four AZURE_* values in .env before starting Cortex.")

    try:
        start_database(url)
    except (FileNotFoundError, subprocess.CalledProcessError):
        raise SystemExit("Check that podman-compose is installed and Podman is running.") from None

    command.upgrade(Config("alembic.ini"), "head")
    uvicorn.run("app.main:app", host="127.0.0.1", port=8000)


if __name__ == "__main__":
    main()
