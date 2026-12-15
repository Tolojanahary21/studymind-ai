import json

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.core.time import utcnow
from app.db.dependencies import get_db
from app.models.conversation import ChatMessage, Conversation
from app.models.document import Document
from app.schemas.conversation import ChatRequest, ConversationCreate
from app.services.ai_service import AIService
from app.services.rag_service import RagService

router = APIRouter()
NO_DOCUMENTS_REPLY = "Aucun document indexé n'est encore disponible. Importez un PDF et attendez la fin de son indexation pour commencer."
NO_MATCH_REPLY = "Je ne trouve pas cette information dans vos documents."


def _owned_conversation(db: Session, conversation_id: int, user_id: int) -> Conversation:
    conversation = (
        db.query(Conversation)
        .filter(Conversation.id == conversation_id, Conversation.user_id == user_id)
        .first()
    )
    if conversation is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conversation


def _message_out(message: ChatMessage) -> dict:
    try:
        sources = json.loads(message.sources_json or "[]")
    except json.JSONDecodeError:
        sources = []
    return {
        "id": message.id,
        "role": message.role,
        "content": message.content,
        "sources": sources,
        "created_at": message.created_at,
    }


@router.get("")
def list_conversations(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    conversations = (
        db.query(Conversation)
        .filter(Conversation.user_id == current_user.id)
        .order_by(Conversation.updated_at.desc())
        .all()
    )
    return [
        {
            "id": conversation.id,
            "title": conversation.title,
            "created_at": conversation.created_at,
            "updated_at": conversation.updated_at,
            "messages_count": len(conversation.messages),
        }
        for conversation in conversations
    ]


@router.post("", status_code=201)
def create_conversation(
    payload: ConversationCreate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    title = (payload.title or "Nouvelle conversation").strip()[:160] or "Nouvelle conversation"
    conversation = Conversation(user_id=current_user.id, title=title)
    db.add(conversation)
    db.commit()
    db.refresh(conversation)
    return {"id": conversation.id, "title": conversation.title}


@router.get("/{conversation_id}")
def get_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    conversation = _owned_conversation(db, conversation_id, current_user.id)
    return {
        "id": conversation.id,
        "title": conversation.title,
        "created_at": conversation.created_at,
        "updated_at": conversation.updated_at,
        "messages": [_message_out(message) for message in conversation.messages],
    }


@router.delete("/{conversation_id}", status_code=204)
def delete_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    conversation = _owned_conversation(db, conversation_id, current_user.id)
    db.delete(conversation)
    db.commit()
    return Response(status_code=204)


@router.post("/{conversation_id}/messages")
def send_message(
    conversation_id: int,
    payload: ChatRequest,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    question = payload.question.strip()
    if not question:
        raise HTTPException(status_code=422, detail="La question ne peut pas être vide.")
    conversation = _owned_conversation(db, conversation_id, current_user.id)
    previous = (
        db.query(ChatMessage)
        .filter(ChatMessage.conversation_id == conversation.id)
        .order_by(ChatMessage.created_at.desc())
        .limit(8)
        .all()
    )
    history = [
        {"role": message.role, "content": message.content}
        for message in reversed(previous)
        if message.role in ("user", "assistant")
    ]

    user_message = ChatMessage(conversation_id=conversation.id, role="user", content=question)
    db.add(user_message)
    if conversation.title == "Nouvelle conversation":
        conversation.title = question[:75] + ("…" if len(question) > 75 else "")
    conversation.updated_at = utcnow()
    db.commit()
    db.refresh(user_message)

    indexed_count = (
        db.query(Document.id)
        .filter(Document.owner_id == current_user.id, Document.processing_status == "ready")
        .count()
    )
    source_chunks = RagService.retrieve(question, current_user.id) if indexed_count else []
    if not indexed_count:
        answer = NO_DOCUMENTS_REPLY
    elif not source_chunks:
        answer = NO_MATCH_REPLY
    else:
        context = "\n\n".join(
            f"[Source {index + 1}: {source['filename']}, passage {source['chunk_index'] + 1}]\n{source['text']}"
            for index, source in enumerate(source_chunks)
        )
        answer = AIService.answer_with_context(question, context, history)

    if answer == NO_MATCH_REPLY:
        sources = []
    else:
        sources = [
            {
                "document_id": source["document_id"],
                "filename": source["filename"],
                "chunk_index": source["chunk_index"],
            }
            for source in source_chunks
        ]
    assistant_message = ChatMessage(
        conversation_id=conversation.id,
        role="assistant",
        content=answer,
        sources_json=json.dumps(sources, ensure_ascii=False),
    )
    db.add(assistant_message)
    db.commit()
    db.refresh(assistant_message)
    return _message_out(assistant_message)
