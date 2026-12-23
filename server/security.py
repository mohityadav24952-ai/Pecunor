"""Password hashing, login tokens and rate limits."""

import base64
import hashlib
import hmac
import os
import time
from collections import defaultdict, deque
from datetime import UTC, datetime, timedelta
from threading import Lock

import jwt

TOKEN_MINUTES = 60


def hash_password(password: str, salt: bytes | None = None) -> str:
    """scrypt is slow on purpose, so stolen hashes are hard to guess. Uses about 16 MB for a moment."""
    salt = salt or os.urandom(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return base64.b64encode(salt).decode() + ":" + base64.b64encode(digest).decode()


def check_password(password: str, stored: str) -> bool:
    salt = base64.b64decode(stored.split(":")[0])
    return hmac.compare_digest(hash_password(password, salt), stored)


def create_token(username: str, secret: str) -> str:
    now = datetime.now(UTC)
    return jwt.encode({"sub": username, "iat": now, "exp": now + timedelta(minutes=TOKEN_MINUTES)}, secret, "HS256")


def read_token(token: str, secret: str) -> str | None:
    """Return the username, or None when the token is wrong or too old."""
    try:
        return str(jwt.decode(token, secret, algorithms=["HS256"], options={"require": ["exp", "sub"]})["sub"])
    except jwt.InvalidTokenError:
        return None


class RateLimiter:
    """Counts calls per key in the last 60 seconds. It lives in memory, which is enough for one small server."""

    def __init__(self) -> None:
        self.calls: dict[str, deque[float]] = defaultdict(deque)
        self.lock = Lock()

    def allow(self, key: str, limit: int) -> bool:
        now = time.monotonic()
        with self.lock:
            if len(self.calls) > 10_000:
                self.calls.clear()
            calls = self.calls[key]
            while calls and calls[0] < now - 60:
                calls.popleft()
            if len(calls) >= limit:
                return False
            calls.append(now)
            return True
