import io
import json
import unittest
from urllib.error import HTTPError
from unittest.mock import patch

from fastapi import HTTPException

from app.services.gemini_api import embed_texts, generate_text, post_json


class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *_args):
        self.close()


class GeminiApiTests(unittest.TestCase):
    def test_generate_text_sends_interaction_request_and_reads_model_output(self):
        response = {
            "status": "completed",
            "steps": [
                {"type": "thought", "signature": "opaque"},
                {"type": "model_output", "content": [{"type": "text", "text": "Réponse."}]},
            ],
        }
        with patch("app.services.gemini_api.GEMINI_API_KEY", "test-key"), patch(
            "app.services.gemini_api.urlopen", return_value=FakeResponse(json.dumps(response).encode())
        ) as urlopen:
            text = generate_text(
                model="gemini-3.5-flash-lite",
                system_instruction="Réponds brièvement.",
                input_text="Utilisateur:\nBonjour",
                max_output_tokens=512,
                json_mode=True,
            )

        self.assertEqual(text, "Réponse.")
        request = urlopen.call_args.args[0]
        self.assertTrue(request.full_url.endswith("/interactions"))
        self.assertEqual(request.get_header("X-goog-api-key"), "test-key")
        payload = json.loads(request.data)
        self.assertEqual(payload["model"], "gemini-3.5-flash-lite")
        self.assertFalse(payload["store"])
        self.assertEqual(payload["generation_config"]["max_output_tokens"], 512)
        self.assertEqual(payload["response_format"]["mime_type"], "application/json")

    def test_embedding_request_uses_gemini_retrieval_task_and_dimension(self):
        vectors = [[0.1, 0.2], [0.3, 0.4]]
        response = {"embeddings": [{"values": vector} for vector in vectors]}
        with patch("app.services.gemini_api.GEMINI_API_KEY", "test-key"), patch(
            "app.services.gemini_api.urlopen", return_value=FakeResponse(json.dumps(response).encode())
        ) as urlopen:
            result = embed_texts(
                ["texte A", "texte B"],
                model="gemini-embedding-001",
                dimensions=2,
                task_type="RETRIEVAL_DOCUMENT",
            )

        self.assertEqual(result, vectors)
        request = urlopen.call_args.args[0]
        self.assertTrue(request.full_url.endswith("/models/gemini-embedding-001:batchEmbedContents"))
        payload = json.loads(request.data)
        self.assertEqual(len(payload["requests"]), 2)
        self.assertEqual(payload["requests"][0]["taskType"], "RETRIEVAL_DOCUMENT")
        self.assertEqual(payload["requests"][0]["outputDimensionality"], 2)

    def test_missing_gemini_key_is_reported_without_network_access(self):
        with patch("app.services.gemini_api.GEMINI_API_KEY", None), patch(
            "app.services.gemini_api.urlopen"
        ) as urlopen:
            with self.assertRaises(HTTPException) as raised:
                post_json("/interactions", {}, operation="de génération")
        self.assertIn("GEMINI_API_KEY", raised.exception.detail)
        urlopen.assert_not_called()

    def test_quota_rejection_is_actionable_and_does_not_log_key(self):
        provider_error = {"error": {"status": "RESOURCE_EXHAUSTED", "message": "quota exceeded"}}
        error = HTTPError(
            "https://generativelanguage.googleapis.com/v1beta/interactions",
            429,
            "Too Many Requests",
            None,
            io.BytesIO(json.dumps(provider_error).encode()),
        )
        with patch("app.services.gemini_api.GEMINI_API_KEY", "test-secret-key"), patch(
            "app.services.gemini_api.urlopen", side_effect=error
        ), self.assertLogs("app.services.gemini_api", level="WARNING") as logs:
            with self.assertRaises(HTTPException) as raised:
                post_json("/interactions", {}, operation="de génération")
        self.assertIn("quota", raised.exception.detail.lower())
        self.assertNotIn("test-secret-key", "\n".join(logs.output))


if __name__ == "__main__":
    unittest.main()
