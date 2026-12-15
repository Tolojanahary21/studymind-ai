import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import (
    FRONTEND_URL,
    SMTP_FROM,
    SMTP_HOST,
    SMTP_PASSWORD,
    SMTP_PORT,
    SMTP_USER,
)


class MailService:
    @staticmethod
    def is_configured() -> bool:
        return bool(SMTP_HOST and SMTP_FROM and SMTP_USER and SMTP_PASSWORD)

    @staticmethod
    def send_password_reset(recipient: str, token: str) -> None:
        if not MailService.is_configured():
            raise RuntimeError("SMTP is not configured")
        link = f"{FRONTEND_URL}/forgot-password?token={token}"
        message = EmailMessage()
        message["Subject"] = "Réinitialisation de votre mot de passe StudyMind AI"
        message["From"] = SMTP_FROM
        message["To"] = recipient
        message.set_content(
            "Une demande de réinitialisation de mot de passe a été faite pour votre compte. "
            "Ce lien expire dans 30 minutes. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message.\n\n"
            f"{link}\n"
        )
        context = ssl.create_default_context()
        if SMTP_PORT == 465:
            with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=15, context=context) as smtp:
                smtp.login(SMTP_USER, SMTP_PASSWORD)
                smtp.send_message(message)
        else:
            with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=15) as smtp:
                smtp.starttls(context=context)
                smtp.login(SMTP_USER, SMTP_PASSWORD)
                smtp.send_message(message)
