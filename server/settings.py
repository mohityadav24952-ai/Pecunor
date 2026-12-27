"""Settings from environment variables. A local .env file is read if it exists."""

import os
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def read_env_file(path: Path) -> None:
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            name, sign, value = line.partition("=")
            if sign and not name.strip().startswith("#"):
                os.environ.setdefault(name.strip(), value.strip())


def database_url(value: str) -> str:
    """Neon gives postgresql:// links. SQLAlchemy needs the driver name as well."""
    if not value:
        return f"sqlite:///{(ROOT / 'pecunor.db').as_posix()}"
    for prefix in ("postgres://", "postgresql://"):
        if value.startswith(prefix):
            return "postgresql+psycopg://" + value.removeprefix(prefix)
    return value


def clean_key(value: str) -> str:
    """A pasted key can bring spaces, a new line or hidden characters. With them, no request can be sent."""
    return "".join(c for c in value if "!" <= c <= "~")


@dataclass
class Settings:
    database_url: str
    jwt_secret: str = ""
    username: str = "investigator"
    password_hash: str = ""
    allowed_origins: list[str] = field(default_factory=lambda: ["http://localhost:3000"])
    bundle_dir: Path = ROOT / "server" / "data"
    requests_per_minute: int = 120
    logins_per_minute: int = 5
    # Case assistant. Without a key it writes template reports.
    groq_api_key: str = field(default="", repr=False)
    groq_model: str = "openai/gpt-oss-120b"
    drafts_per_minute: int = 3
    model_drafts_per_day: int = 20

    @property
    def login_enabled(self) -> bool:
        return len(self.jwt_secret) >= 32 and bool(self.password_hash)


def load_settings() -> Settings:
    read_env_file(ROOT / ".env")
    env = os.environ
    return Settings(
        database_url=database_url(env.get("DATABASE_URL", "")),
        jwt_secret=env.get("JWT_SECRET", ""),
        username=env.get("INVESTIGATOR_USERNAME", "investigator"),
        password_hash=env.get("INVESTIGATOR_PASSWORD_HASH", ""),
        groq_api_key=clean_key(env.get("GROQ_API_KEY", "")),
        groq_model=env.get("GROQ_MODEL", "") or Settings.groq_model,
        allowed_origins=[
            o.strip() for o in env.get("ALLOWED_ORIGINS", "http://localhost:3000").split(",") if o.strip()
        ],
    )
