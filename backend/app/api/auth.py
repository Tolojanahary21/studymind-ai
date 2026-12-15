import hashlib
import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.db.dependencies import get_db
from app.schemas.auth import (
    LoginRequest,
    PasswordResetConfirm,
    PasswordResetRequest,
    RegisterRequest,
)
from app.models.password_reset import PasswordResetToken
from app.models.user import User
from app.core.security import hash_password
from app.services.mail_service import MailService
from app.core.time import utcnow
from app.services.auth_service import AuthService

router = APIRouter()

@router.post("/register")
def register(
    payload: RegisterRequest,
    db: Session = Depends(get_db),
):
    try:
        return AuthService.register(db, payload)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/login")
def login(
    payload: LoginRequest,
    db: Session = Depends(get_db),
):
    try:
        return AuthService.login(db, payload)
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))


@router.post("/password-reset/request")
def request_password_reset(
    payload: PasswordResetRequest,
    db: Session = Depends(get_db),
):
    if not MailService.is_configured():
        raise HTTPException(
            status_code=503,
            detail="La réinitialisation par e-mail n'est pas configurée. Renseignez SMTP_HOST, SMTP_USER, SMTP_PASSWORD et SMTP_FROM.",
        )

    generic_response = {"message": "Si cette adresse correspond à un compte, un lien de réinitialisation va être envoyé."}
    user = db.query(User).filter(func.lower(User.email) == payload.email).first()
    if user is None:
        return generic_response

    recent_request = (
        db.query(PasswordResetToken.id)
        .filter(
            PasswordResetToken.email == user.email,
            PasswordResetToken.created_at >= utcnow() - timedelta(minutes=1),
        )
        .first()
    )
    if recent_request:
        return generic_response

    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    record = PasswordResetToken(
        email=user.email,
        token_hash=token_hash,
        expires_at=utcnow() + timedelta(minutes=30),
    )
    db.add(record)
    db.commit()
    try:
        MailService.send_password_reset(user.email, token)
    except Exception as exc:
        db.rollback()
        db.query(PasswordResetToken).filter(PasswordResetToken.id == record.id).delete()
        db.commit()
        raise HTTPException(status_code=502, detail="Le service d'e-mail n'a pas pu envoyer le lien.") from exc
    return generic_response


@router.post("/password-reset/confirm")
def confirm_password_reset(
    payload: PasswordResetConfirm,
    db: Session = Depends(get_db),
):
    token_hash = hashlib.sha256(payload.token.encode("utf-8")).hexdigest()
    record = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.token_hash == token_hash, PasswordResetToken.used_at.is_(None))
        .with_for_update()
        .first()
    )
    if record is None or record.expires_at <= utcnow():
        raise HTTPException(status_code=400, detail="Ce lien de réinitialisation est invalide ou expiré.")

    user = db.query(User).filter(func.lower(User.email) == record.email.lower()).first()
    if user is None:
        raise HTTPException(status_code=400, detail="Ce lien de réinitialisation est invalide ou expiré.")
    record.used_at = utcnow()
    user.hashed_password = hash_password(payload.password)
    user.token_version += 1
    db.query(PasswordResetToken).filter(
        PasswordResetToken.email == record.email,
        PasswordResetToken.used_at.is_(None),
    ).update({PasswordResetToken.used_at: utcnow()}, synchronize_session=False)
    db.commit()
    return {"message": "Votre mot de passe a été modifié. Vous pouvez vous connecter."}
