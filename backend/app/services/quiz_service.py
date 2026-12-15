from sqlalchemy.orm import Session

from app.models.quiz import Quiz
from app.models.question import Question


class QuizService:

    @staticmethod
    def save_quiz(
        db: Session,
        document_id: int,
        quiz_data: list
    ):

        quiz = Quiz(
            document_id=document_id
        )

        try:
            db.add(quiz)
            db.flush()
            for item in quiz_data:
                db.add(
                    Question(
                        quiz_id=quiz.id,
                        difficulty=item["difficulty"],
                        question=item["question"],
                        choice_a=item["choices"][0],
                        choice_b=item["choices"][1],
                        choice_c=item["choices"][2],
                        choice_d=item["choices"][3],
                        answer=item["answer"],
                    )
                )
            db.commit()
            db.refresh(quiz)
            return quiz
        except Exception:
            db.rollback()
            raise
