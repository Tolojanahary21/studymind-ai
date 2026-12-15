from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, UploadFile
from pypdf import PdfReader

from app.core.config import MAX_UPLOAD_BYTES, UPLOAD_DIR


class DocumentService:
    @staticmethod
    def original_filename(filename: str | None) -> str:
        # Upload names may be produced on another operating system, so treat
        # both slash styles as path separators before keeping the display name.
        basename = (filename or "document.pdf").replace("\\", "/").rsplit("/", 1)[-1]
        return basename[:255]

    @staticmethod
    def save_file(file: UploadFile) -> str:
        filename = DocumentService.original_filename(file.filename)
        if not filename or Path(filename).suffix.lower() != ".pdf":
            raise HTTPException(status_code=415, detail="Seuls les fichiers PDF sont acceptés.")
        if file.content_type not in (None, "", "application/pdf", "application/octet-stream"):
            raise HTTPException(status_code=415, detail="Le type du fichier doit être PDF.")

        UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        destination = (UPLOAD_DIR / f"{uuid4().hex}.pdf").resolve()
        if not destination.is_relative_to(UPLOAD_DIR):
            raise HTTPException(status_code=400, detail="Nom de fichier invalide.")

        size = 0
        header = bytearray()
        try:
            file.file.seek(0)
            with destination.open("wb") as output:
                while chunk := file.file.read(1024 * 1024):
                    size += len(chunk)
                    if size > MAX_UPLOAD_BYTES:
                        raise HTTPException(status_code=413, detail="Le fichier dépasse la taille maximale de 15 Mo.")
                    if len(header) < 1024:
                        header.extend(chunk[: 1024 - len(header)])
                    output.write(chunk)
            if b"%PDF-" not in header:
                raise HTTPException(status_code=415, detail="Le fichier importé n'est pas un PDF valide.")
        except Exception:
            destination.unlink(missing_ok=True)
            raise

        return str(destination)

    @staticmethod
    def extract_text(filepath: str) -> str:
        try:
            reader = PdfReader(filepath, strict=False)
            if len(reader.pages) > 400:
                raise HTTPException(status_code=413, detail="Le document dépasse la limite de 400 pages.")
            if reader.is_encrypted and not reader.decrypt(""):
                raise HTTPException(status_code=422, detail="Les PDF protégés par mot de passe ne sont pas pris en charge.")
            text = "\n".join(page.extract_text() or "" for page in reader.pages).strip()
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(status_code=422, detail="Le fichier PDF est illisible ou endommagé.") from exc

        if not text:
            raise HTTPException(status_code=422, detail="Aucun texte exploitable n'a été trouvé dans ce PDF.")
        if len(text) > 2_000_000:
            raise HTTPException(status_code=413, detail="Le texte extrait dépasse la limite autorisée.")
        return text

    @staticmethod
    def delete_file(filepath: str | None) -> None:
        if not filepath:
            return
        try:
            path = Path(filepath).resolve()
            if path.is_relative_to(UPLOAD_DIR) and path.is_file():
                path.unlink()
        except OSError:
            pass

    @staticmethod
    def split_into_chunks(text: str) -> list[str]:
        from app.core.config import RAG_CHUNK_OVERLAP, RAG_CHUNK_SIZE

        if RAG_CHUNK_SIZE <= 0 or not 0 <= RAG_CHUNK_OVERLAP < RAG_CHUNK_SIZE:
            raise RuntimeError("RAG_CHUNK_SIZE and RAG_CHUNK_OVERLAP are not configured correctly.")
        clean_text = " ".join(text.split())
        chunks: list[str] = []
        start = 0
        while start < len(clean_text):
            end = min(start + RAG_CHUNK_SIZE, len(clean_text))
            if end < len(clean_text):
                boundary = clean_text.rfind(" ", start + RAG_CHUNK_SIZE // 2, end)
                if boundary > start:
                    end = boundary
            chunk = clean_text[start:end].strip()
            if chunk:
                chunks.append(chunk)
            if end >= len(clean_text):
                break
            start = max(end - RAG_CHUNK_OVERLAP, start + 1)
        if len(chunks) > 500:
            raise HTTPException(status_code=413, detail="Le document contient trop de passages pour être indexé.")
        return chunks
