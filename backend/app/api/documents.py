import logging
from datetime import timedelta

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.core.time import utcnow
from app.db.database import SessionLocal
from app.db.dependencies import get_db
from app.models.document import Document
from app.models.quiz import Quiz
from app.models.quiz_attempt import QuizAttempt
from app.services.ai_service import AIService
from app.services.document_service import DocumentService
from app.services.quiz_service import QuizService
from app.services.vector_store import QdrantStore

logger = logging.getLogger(__name__)
router = APIRouter()


def _index_document(document_id: int) -> None:
    db = SessionLocal()
    try:
        document = db.query(Document).filter(Document.id == document_id).first()
        if document is None:
            return
        owner_id = document.owner_id
        document.processing_status = "processing"
        document.processing_error = None
        db.commit()
        from app.services.rag_service import RagService

        RagService.index_document(document.id, document.owner_id, document.filename, document.content)
        db.expire_all()
        document = db.query(Document).filter(Document.id == document_id).first()
        if document is None:
            # The owner may have deleted the PDF while indexing was in flight.
            QdrantStore.delete_document(owner_id, document_id)
            return
        document.processing_status = "ready"
        document.processing_error = None
        db.commit()
    except Exception as exc:
        db.rollback()
        document = db.query(Document).filter(Document.id == document_id).first()
        if document is not None:
            document.processing_status = "failed"
            document.processing_error = exc.detail[:500] if isinstance(exc, HTTPException) and isinstance(exc.detail, str) else "Indexation impossible. Vérifiez la configuration Gemini et Qdrant."
            db.commit()
        try:
            if document is not None:
                QdrantStore.delete_document(document.owner_id, document.id)
        except Exception:
            logger.exception("Could not remove partial Qdrant index for document %s", document_id)
        logger.exception("RAG indexing failed for document %s", document_id)
    finally:
        db.close()


@router.post("/upload", status_code=202)
def upload_document(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    filepath = DocumentService.save_file(file)
    try:
        content = DocumentService.extract_text(filepath)
        document = Document(
            filename=DocumentService.original_filename(file.filename),
            filepath=filepath,
            content=content,
            owner_id=current_user.id,
            processing_status="pending",
        )
        db.add(document)
        db.commit()
        db.refresh(document)
    except Exception:
        db.rollback()
        DocumentService.delete_file(filepath)
        raise

    background_tasks.add_task(_index_document, document.id)
    return {
        "id": document.id,
        "filename": document.filename,
        "characters": len(content),
        "processing_status": document.processing_status,
    }


@router.get("")
def get_my_documents(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    documents = (
        db.query(Document)
        .filter(Document.owner_id == current_user.id)
        .order_by(Document.id.desc())
        .all()
    )
    return [
        {
            "id": doc.id,
            "filename": doc.filename,
            "characters": len(doc.content or ""),
            "processing_status": doc.processing_status,
            "processing_error": doc.processing_error,
            "created_at": doc.created_at.isoformat() if doc.created_at else None,
        }
        for doc in documents
    ]


@router.get("/{document_id}")
def get_document(document_id: int, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    document = (
        db.query(Document)
        .filter(Document.id == document_id, Document.owner_id == current_user.id)
        .first()
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return {
        "id": document.id,
        "filename": document.filename,
        "name": document.filename,
        "type": "PDF",
        "created_at": document.created_at.isoformat() if document.created_at else None,
        "processing_status": document.processing_status,
        "processing_error": document.processing_error,
        "characters": len(document.content or ""),
    }


@router.post("/{document_id}/index", status_code=202)
def reindex_document(
    document_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    document = (
        db.query(Document)
        .filter(Document.id == document_id, Document.owner_id == current_user.id)
        .first()
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found")
    if document.processing_status in ("processing", "pending"):
        last_update = document.updated_at or document.created_at or utcnow()
        stale_after = timedelta(minutes=30 if document.processing_status == "processing" else 5)
        if utcnow() - last_update < stale_after:
            raise HTTPException(status_code=409, detail="L’indexation est en attente ou en cours. Réessayez plus tard.")
    document.processing_status = "pending"
    document.processing_error = None
    db.commit()
    background_tasks.add_task(_index_document, document.id)
    return {"id": document.id, "processing_status": document.processing_status}


@router.delete("/{document_id}", status_code=204)
def delete_document(document_id: int, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    document = (
        db.query(Document)
        .filter(Document.id == document_id, Document.owner_id == current_user.id)
        .first()
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found")

    QdrantStore.delete_document(
        current_user.id,
        document.id,
        required=document.processing_status in ("ready", "processing"),
    )
    quiz_ids = [quiz.id for quiz in db.query(Quiz.id).filter(Quiz.document_id == document.id).all()]
    if quiz_ids:
        db.query(QuizAttempt).filter(QuizAttempt.quiz_id.in_(quiz_ids)).delete(synchronize_session=False)
    filepath = document.filepath
    db.delete(document)
    db.commit()
    DocumentService.delete_file(filepath)
    # Cover a concurrent indexing task that upserted vectors just after the
    # pre-delete cleanup and before the row was removed from PostgreSQL.
    try:
        QdrantStore.delete_document(current_user.id, document_id)
    except HTTPException:
        logger.exception("Could not finish Qdrant cleanup for deleted document %s", document_id)
    return None


@router.post("/{document_id}/summary")
def generate_summary(document_id: int, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    document = (
        db.query(Document)
        .filter(Document.id == document_id, Document.owner_id == current_user.id)
        .first()
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return {
        "document_id": document.id,
        "title": document.filename,
        "summary": AIService.generate_summary(document.content),
    }


@router.post("/{document_id}/quiz")
def generate_quiz(document_id: int, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    document = (
        db.query(Document)
        .filter(Document.id == document_id, Document.owner_id == current_user.id)
        .first()
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found")
    quiz_data = AIService.generate_quiz(document.content)
    quiz = QuizService.save_quiz(db=db, document_id=document.id, quiz_data=quiz_data)
    return {"quiz_id": quiz.id, "document_id": document.id, "questions_count": len(quiz_data)}
