from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.dependencies import get_db
from app.models.document import Document
from app.models.question import Question
from app.models.quiz import Quiz
from app.models.quiz_attempt import QuizAttempt
from app.schemas.quiz import QuizSubmitRequest
from app.services.quiz_service import QuizService

router = APIRouter()


@router.get("/history")
def get_history(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    rows = (
        db.query(QuizAttempt, Document.filename)
        .join(Quiz, QuizAttempt.quiz_id == Quiz.id)
        .join(Document, Quiz.document_id == Document.id)
        .filter(QuizAttempt.user_id == current_user.id, Document.owner_id == current_user.id)
        .order_by(QuizAttempt.created_at.desc())
        .all()
    )
    return [
        {
            "id": attempt.id,
            "quiz_id": attempt.quiz_id,
            "document_name": filename,
            "score": attempt.score,
            "total_questions": attempt.total_questions,
            "percentage": round(attempt.score * 100 / attempt.total_questions, 1) if attempt.total_questions else 0,
            "created_at": attempt.created_at.isoformat() if attempt.created_at else None,
        }
        for attempt, filename in rows
    ]


def _owned_quiz(db: Session, quiz_id: int, user_id: int) -> Quiz:
    quiz = (
        db.query(Quiz)
        .join(Document, Quiz.document_id == Document.id)
        .filter(Quiz.id == quiz_id, Document.owner_id == user_id)
        .first()
    )
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz not found")
    return quiz


@router.get("/{quiz_id}")
def get_quiz(
    quiz_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    quiz = _owned_quiz(db, quiz_id, current_user.id)
    questions = db.query(Question).filter(Question.quiz_id == quiz.id).order_by(Question.id).all()
    if not questions:
        raise HTTPException(status_code=404, detail="Quiz has no questions")
    return {
        "quiz_id": quiz.id,
        "document_id": quiz.document_id,
        "questions": [
            {
                "id": question.id,
                "difficulty": question.difficulty,
                "question": question.question,
                "choices": [question.choice_a, question.choice_b, question.choice_c, question.choice_d],
            }
            for question in questions
        ],
    }


@router.post("/{quiz_id}/submit")
def submit_quiz(
    quiz_id: int,
    payload: QuizSubmitRequest,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    quiz = _owned_quiz(db, quiz_id, current_user.id)
    questions = db.query(Question).filter(Question.quiz_id == quiz.id).all()
    correct_answers = {question.id: question.answer for question in questions}
    if set(payload.answers) != set(correct_answers):
        raise HTTPException(status_code=422, detail="Répondez à chaque question du quiz.")

    score = 0
    for question in questions:
        choices = {question.choice_a, question.choice_b, question.choice_c, question.choice_d}
        selected = payload.answers[question.id]
        if selected not in choices:
            raise HTTPException(status_code=422, detail="Une réponse ne correspond pas aux choix proposés.")
        if selected == question.answer:
            score += 1

    attempt = QuizAttempt(
        user_id=current_user.id,
        quiz_id=quiz.id,
        score=score,
        total_questions=len(questions),
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)
    return {
        "message": "Quiz submitted",
        "attempt_id": attempt.id,
        "score": score,
        "total_questions": len(questions),
        "correct_answers": correct_answers,
    }
