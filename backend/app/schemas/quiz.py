from pydantic import BaseModel, Field


class QuizSubmitRequest(BaseModel):
    answers: dict[int, str] = Field(min_length=1, max_length=100)
