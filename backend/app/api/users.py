from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.user import User
from app.schemas.user import UserResponse
from app.schemas.profile import ProfileUpdate
from app.db.dependencies import get_db

from app.core.dependencies import (
    get_current_user
)

router = APIRouter()


@router.get(
    "/me",
    response_model=UserResponse
)
def get_me(
    current_user: User = Depends(
        get_current_user
    )
):

    return current_user


@router.patch("/me", response_model=UserResponse)
def update_me(
    payload: ProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    existing = (
        db.query(User)
        .filter(func.lower(User.email) == payload.email, User.id != current_user.id)
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="Cette adresse e-mail est déjà utilisée.")
    current_user.firstname = payload.firstname
    current_user.lastname = payload.lastname
    current_user.email = payload.email
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Cette adresse e-mail est déjà utilisée.") from exc
    db.refresh(current_user)
    return current_user
