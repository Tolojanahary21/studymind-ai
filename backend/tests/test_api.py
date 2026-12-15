import io
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException, UploadFile
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base
from app.db.dependencies import get_db
from app.main import app
from app.models.document import Document
from app.models.question import Question
from app.models.quiz import Quiz
from app.services.document_service import DocumentService
from app.services.rag_service import RagService
from app.services.vector_store import QdrantStore


class StudyMindApiTests(unittest.TestCase):
    """Endpoint tests use a separate in-memory SQLite database, never the configured database."""

    @classmethod
    def setUpClass(cls):
        cls.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        cls.session_factory = sessionmaker(bind=cls.engine, autoflush=False, autocommit=False)

        def override_get_db():
            db = cls.session_factory()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls):
        app.dependency_overrides.clear()
        cls.client.close()
        Base.metadata.drop_all(cls.engine)
        cls.engine.dispose()

    def setUp(self):
        Base.metadata.drop_all(self.engine)
        Base.metadata.create_all(self.engine)
        self.uploaded_filepaths: list[str] = []

    def tearDown(self):
        for filepath in self.uploaded_filepaths:
            DocumentService.delete_file(filepath)

    def register(self, email: str, lastname: str = "User") -> dict:
        response = self.client.post(
            "/api/auth/register",
            json={
                "firstname": "Study",
                "lastname": lastname,
                "email": email,
                "password": "test-password-123",
            },
        )
        self.assertEqual(response.status_code, 200, response.text)
        return {"Authorization": f"Bearer {response.json()['access_token']}"}

    def upload_pdf(self, headers: dict) -> int:
        pdf_path = Path(__file__).resolve().parents[1] / "uploads" / "PythonML.pdf"
        with patch("app.api.documents._index_document"):
            response = self.client.post(
                "/api/documents/upload",
                headers=headers,
                files={"file": ("PythonML.pdf", pdf_path.read_bytes(), "application/pdf")},
            )
        self.assertEqual(response.status_code, 202, response.text)
        document_id = response.json()["id"]
        with self.session_factory() as db:
            document = db.query(Document).filter(Document.id == document_id).one()
            self.uploaded_filepaths.append(document.filepath)
        return document_id

    def test_auth_owner_isolation_quiz_scoring_and_conversation_history(self):
        first_user = self.register("first@example.com")
        second_user = self.register("second@example.com", "Other")
        self.assertEqual(self.client.get("/api/users/me").status_code, 401)
        self.assertEqual(
            self.client.post(
                "/api/auth/login",
                json={"email": "first@example.com", "password": "incorrect"},
            ).status_code,
            401,
        )

        document_id = self.upload_pdf(first_user)
        with self.session_factory() as db:
            quiz = Quiz(document_id=document_id)
            db.add(quiz)
            db.flush()
            question = Question(
                quiz_id=quiz.id,
                difficulty="easy",
                question="Choose A",
                choice_a="A",
                choice_b="B",
                choice_c="C",
                choice_d="D",
                answer="A",
            )
            db.add(question)
            document = db.query(Document).filter(Document.id == document_id).one()
            document.processing_status = "failed"
            document.processing_error = "Gemini n'est pas configuré."
            db.commit()
            quiz_id, question_id = quiz.id, question.id

        self.assertEqual(self.client.get(f"/api/documents/{document_id}", headers=second_user).status_code, 404)
        own_document = self.client.get(f"/api/documents/{document_id}", headers=first_user)
        self.assertEqual(own_document.json()["processing_error"], "Gemini n'est pas configuré.")
        quiz_response = self.client.get(f"/api/quizzes/{quiz_id}", headers=first_user)
        self.assertEqual(quiz_response.status_code, 200)
        self.assertNotIn("answer", quiz_response.json()["questions"][0])
        self.assertEqual(self.client.get(f"/api/quizzes/{quiz_id}", headers=second_user).status_code, 404)
        self.assertEqual(
            self.client.post(
                f"/api/quizzes/{quiz_id}/submit",
                headers=first_user,
                json={"score": 1, "total_questions": 1},
            ).status_code,
            422,
        )
        submitted = self.client.post(
            f"/api/quizzes/{quiz_id}/submit",
            headers=first_user,
            json={"answers": {str(question_id): "B"}},
        )
        self.assertEqual(submitted.status_code, 200, submitted.text)
        self.assertEqual(submitted.json()["score"], 0)
        self.assertEqual(submitted.json()["correct_answers"][str(question_id)], "A")
        self.assertEqual(self.client.get("/api/quizzes/history", headers=first_user).json()[0]["score"], 0)

        conversation = self.client.post("/api/conversations", headers=first_user, json={})
        self.assertEqual(conversation.status_code, 201)
        conversation_id = conversation.json()["id"]
        self.assertEqual(self.client.get(f"/api/conversations/{conversation_id}", headers=second_user).status_code, 404)
        answer = self.client.post(
            f"/api/conversations/{conversation_id}/messages",
            headers=first_user,
            json={"question": "What is in my PDF?"},
        )
        self.assertEqual(answer.status_code, 200, answer.text)
        self.assertTrue(answer.json()["content"].startswith("Aucun document"))
        self.assertEqual(len(self.client.get(f"/api/conversations/{conversation_id}", headers=first_user).json()["messages"]), 2)
        self.assertEqual(self.client.delete(f"/api/conversations/{conversation_id}", headers=first_user).status_code, 204)

        deleted = self.client.delete(f"/api/documents/{document_id}", headers=first_user)
        self.assertEqual(deleted.status_code, 204, deleted.text)
        self.assertFalse(Path(self.uploaded_filepaths[-1]).exists())
        self.assertEqual(self.client.get("/api/quizzes/history", headers=first_user).json(), [])

    def test_profile_updates_and_email_uniqueness(self):
        first_user = self.register("first@example.com")
        self.register("second@example.com", "Other")
        conflict = self.client.patch(
            "/api/users/me",
            headers=first_user,
            json={"firstname": "Study", "lastname": "User", "email": "second@example.com"},
        )
        self.assertEqual(conflict.status_code, 409)
        updated = self.client.patch(
            "/api/users/me",
            headers=first_user,
            json={"firstname": "Ada", "lastname": "User", "email": "ada@example.com"},
        )
        self.assertEqual(updated.status_code, 200, updated.text)
        self.assertEqual(updated.json()["firstname"], "Ada")

    def test_pdf_validation_and_extraction(self):
        user = self.register("first@example.com")
        invalid = self.client.post(
            "/api/documents/upload",
            headers=user,
            files={"file": ("not-a-pdf.pdf", b"this is not a PDF", "application/pdf")},
        )
        self.assertEqual(invalid.status_code, 415)
        pdf_path = Path(__file__).resolve().parents[1] / "uploads" / "PythonML.pdf"
        self.assertTrue(DocumentService.extract_text(str(pdf_path)).strip())

    def test_pdf_signature_can_follow_legal_prefix_and_filename_is_sanitized(self):
        upload = UploadFile(
            filename=r"..\private\cours.pdf",
            file=io.BytesIO(b"%PDF-1.4\n" + b" " * 12),
        )
        filepath = DocumentService.save_file(upload)
        self.uploaded_filepaths.append(filepath)
        self.assertEqual(DocumentService.original_filename(upload.filename), "cours.pdf")
        self.assertTrue(Path(filepath).read_bytes().startswith(b"%PDF-1.4"))

    def test_rag_search_scopes_vectors_and_returns_document_sources(self):
        vector = [0.0] * 1536
        point = {
            "payload": {
                "owner_id": 42,
                "document_id": 7,
                "filename": "Cours.pdf",
                "chunk_index": 2,
                "text": "Le passage utile.",
            },
            "score": 0.8,
        }
        with patch("app.services.rag_service._embed", return_value=[vector]), patch.object(
            QdrantStore, "ensure_collection"
        ), patch.object(QdrantStore, "search", return_value=[point]) as search:
            sources = RagService.retrieve("Question", 42)
        search.assert_called_once_with(vector, 42)
        self.assertEqual(sources[0]["document_id"], 7)
        self.assertEqual(sources[0]["filename"], "Cours.pdf")
        self.assertEqual(sources[0]["text"], "Le passage utile.")

    def test_qdrant_search_builds_owner_filter_and_dimension_mismatch_is_not_recreated(self):
        with patch.object(QdrantStore, "_request", return_value={"result": {"points": []}}) as request:
            self.assertEqual(QdrantStore.search([0.0] * 1536, 42), [])
        method, path, body = request.call_args.args
        self.assertEqual(method, "POST")
        self.assertIn("/points/query", path)
        self.assertEqual(body["filter"]["must"][0]["key"], "owner_id")
        self.assertEqual(body["filter"]["must"][0]["match"]["value"], 42)

        existing_collection = {"result": {"config": {"params": {"vectors": {"size": 1024}}}}}
        with patch.object(QdrantStore, "_request", return_value=existing_collection) as request:
            with self.assertRaises(HTTPException) as raised:
                QdrantStore.ensure_collection()
        self.assertEqual(raised.exception.status_code, 503)
        request.assert_called_once()

    def test_reindexing_uses_stable_qdrant_point_ids(self):
        with patch("app.services.rag_service._embed", return_value=[[0.0], [1.0]]), patch.object(
            DocumentService, "split_into_chunks", return_value=["passage one", "passage two"]
        ), patch.object(QdrantStore, "ensure_collection"), patch.object(QdrantStore, "upsert_chunks") as upsert:
            RagService.index_document(7, 42, "Cours.pdf", "ignored")
            RagService.index_document(7, 42, "Cours.pdf", "ignored")
        first_ids = [point["id"] for point in upsert.call_args_list[0].args[0]]
        second_ids = [point["id"] for point in upsert.call_args_list[1].args[0]]
        self.assertEqual(first_ids, second_ids)
        self.assertEqual(len(set(first_ids)), 2)

    def test_chat_response_persists_rag_sources(self):
        user = self.register("first@example.com")
        document_id = self.upload_pdf(user)
        with self.session_factory() as db:
            document = db.query(Document).filter(Document.id == document_id).one()
            document.processing_status = "ready"
            db.commit()

        source = {
            "document_id": document_id,
            "filename": "PythonML.pdf",
            "chunk_index": 1,
            "text": "Le passage utile.",
            "score": 0.9,
        }
        with patch("app.api.conversations.RagService.retrieve", return_value=[source]), patch(
            "app.api.conversations.AIService.answer_with_context", return_value="Réponse contextualisée."
        ):
            conversation = self.client.post("/api/conversations", headers=user, json={})
            response = self.client.post(
                f"/api/conversations/{conversation.json()['id']}/messages",
                headers=user,
                json={"question": "Que dit le document ?"},
            )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["content"], "Réponse contextualisée.")
        self.assertEqual(response.json()["sources"][0]["document_id"], document_id)

    def test_missing_gemini_key_returns_configuration_error(self):
        with patch("app.services.gemini_api.GEMINI_API_KEY", None):
            with self.assertRaises(HTTPException) as raised:
                RagService.retrieve("question", 1)
        self.assertEqual(raised.exception.status_code, 503)


if __name__ == "__main__":
    unittest.main()
