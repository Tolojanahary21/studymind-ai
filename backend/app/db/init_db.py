from pathlib import Path

from alembic import command
from alembic.config import Config


if __name__ == "__main__":
    backend_dir = Path(__file__).resolve().parents[2]
    command.upgrade(Config(str(backend_dir / "alembic.ini")), "head")
