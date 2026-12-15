from passlib.context import CryptContext
from jose import jwt, JWTError
from datetime import datetime, timedelta, timezone
from typing import Optional

from app.core.config import JWT_SECRET

pwd_context = CryptContext(
    schemes=["bcrypt"],
    deprecated="auto"
)

ALGORITHM = "HS256"


def _secret_key() -> str:
    if not JWT_SECRET or len(JWT_SECRET) < 32:
        raise RuntimeError("JWT_SECRET must contain at least 32 characters.")
    return JWT_SECRET


# -----------------------------
# Password Hashing
# -----------------------------

def hash_password(password: str) -> str:
    if len(password.encode("utf-8")) > 72:
        raise ValueError("Password must be at most 72 bytes.")
    return pwd_context.hash(password)


def verify_password(
    plain_password: str,
    hashed_password: str
) -> bool:
    return pwd_context.verify(
        plain_password,
        hashed_password
    )


# -----------------------------
# JWT Creation
# -----------------------------

def create_access_token(data: dict) -> str:

    to_encode = data.copy()

    expire = datetime.now(timezone.utc) + timedelta(hours=12)

    to_encode.update(
        {
            "exp": expire
        }
    )

    encoded_jwt = jwt.encode(
        to_encode,
        _secret_key(),
        algorithm=ALGORITHM
    )

    return encoded_jwt


# -----------------------------
# JWT Decoding
# -----------------------------

def decode_token(
    token: str
) -> Optional[dict]:

    try:

        payload = jwt.decode(
            token,
            _secret_key(),
            algorithms=[ALGORITHM]
        )

        return payload

    except JWTError:

        return None
