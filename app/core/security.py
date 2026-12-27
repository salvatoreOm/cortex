import hashlib
import secrets

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.models.user import User
from app.repositories import user_repo


def generate_api_key() -> str:
    return secrets.token_urlsafe(32)


def hash_api_key(raw_key: str) -> str:
    return hashlib.sha256(raw_key.encode()).hexdigest()


async def get_current_user(
    x_api_key: str | None = Header(
        default=None, alias="X-API-Key", description="API key returned by POST /auth/signup"
    ),
    db: AsyncSession = Depends(get_db),
) -> User:
    user = None
    if x_api_key:
        user = await user_repo.get_by_api_key_hash(db, hash_api_key(x_api_key))
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or missing API key")
    return user
