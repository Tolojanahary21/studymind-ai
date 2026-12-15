# StudyMind AI

StudyMind AI is a learning workspace for PDF documents. It includes account registration and login, document upload and summaries, generated quizzes, quiz history, and a document-grounded assistant with saved conversations and source references.

## Architecture

- Frontend: Next.js 16, React 19, TypeScript, Tailwind CSS 4
- API: FastAPI, Pydantic 2, SQLAlchemy 2, JWT authentication
- Database: PostgreSQL
- RAG: Gemini text generation and `gemini-embedding-001` embeddings, with vectors stored and searched in Qdrant
- PDF processing: pypdf; text extraction and indexing run after the upload response

Every document, quiz and conversation endpoint checks the authenticated owner. Chat retrieval applies an owner filter in Qdrant. The quiz score is calculated by the API; correct answers are returned only after submission.

## Prerequisites

- Python 3.11 or later
- Node.js 20 or later and npm
- PostgreSQL 14 or later
- Qdrant with the points query API (the supplied Compose file uses the official image)
- A Gemini API key for summaries, quiz generation, embeddings and chat
- SMTP credentials if users need password-reset emails

Docker Compose can start local PostgreSQL and Qdrant. It keeps data in named volumes; do not use `docker compose down -v` unless you intentionally want to erase those volumes.

## Configuration

Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL` and a long random `JWT_SECRET`. Add `GEMINI_API_KEY` and `QDRANT_URL` to enable AI and document indexing. Create a Gemini API key in Google AI Studio. The default generation model is `gemini-3.5-flash-lite`; embeddings use `gemini-embedding-001`. For local services started with Compose, use the example database URL and `http://localhost:6333` for Qdrant.

The embedding model defaults to 1536 dimensions. Keep `EMBEDDING_DIMENSIONS` consistent with the model and Qdrant collection. Gemini embeddings use a dedicated collection name so vectors from another provider are never mixed; the application checks the collection dimension and never recreates or deletes a collection to resolve a mismatch.

Google's current free tier has limited model availability and quotas. Its terms say free-tier content may be used to improve Google products, so avoid sending sensitive or personal documents through that tier. See [Gemini API pricing and tier details](https://ai.google.dev/gemini-api/docs/pricing).

Copy `.env.example` to the repository root before starting Compose and set a local PostgreSQL password. Copy `frontend/.env.example` to `frontend/.env.local` to set the API URL and the frontend origin used by CORS. These example files contain no secrets.

Password reset sends a single-use link that expires after 30 minutes. Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, and `FRONTEND_URL` in `backend/.env` to enable it. Without SMTP, the reset endpoint explains which values are missing.

## Install and run

From the repository root, start the local data services:

```powershell
docker compose up -d postgres qdrant
```

Install and migrate the backend:

```powershell
cd backend
py -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload
```

The migration creates tables that are missing, adds document indexing and token version columns when needed, and creates indexes used by owner scoped lookups. It does not drop or truncate tables or remove existing records. `alembic downgrade` is intentionally non-destructive and does not roll back application data.

In another terminal, install and start the frontend:

```powershell
cd frontend
npm ci
npm run dev
```

Open `http://localhost:3000`. The API docs are available at `http://localhost:8000/docs`.

## RAG flow

1. The API validates the PDF extension, content type, PDF signature and 15 MB limit, then extracts text.
2. The document record and extracted text are saved in PostgreSQL. A background task chunks the text and requests Gemini embeddings.
3. The API creates the configured Qdrant collection if it is missing, then stores vectors with the owner, document and source passage metadata.
4. Chat embeds the question and searches only vectors belonging to the current user. It sends the retrieved passages and recent conversation turns to Gemini.
5. If no passage meets the configured relevance threshold, the assistant says it could not find the answer in the documents. Responses include the documents and passages used.
6. Conversations and their messages are saved in PostgreSQL and can be reopened or deleted from the chat page.

Documents show `pending`, `processing`, `ready` or `failed` indexing status on `/documents`. Failed jobs can be retried there. If Gemini or Qdrant configuration is missing, the PDF remains saved while its indexing state reports the failure.

## Main API routes

- `POST /api/auth/register`, `POST /api/auth/login`
- `POST /api/auth/password-reset/request`, `POST /api/auth/password-reset/confirm`
- `GET /api/users/me`, `GET /api/dashboard/stats`
- `POST /api/documents/upload`, `GET /api/documents`, `GET /api/documents/{id}`
- `POST /api/documents/{id}/index`, `DELETE /api/documents/{id}`
- `POST /api/documents/{id}/summary`, `POST /api/documents/{id}/quiz`
- `GET /api/quizzes/history`, `GET /api/quizzes/{id}`, `POST /api/quizzes/{id}/submit`
- `GET/POST /api/conversations`, `GET/DELETE /api/conversations/{id}`
- `POST /api/conversations/{id}/messages`

All document, quiz and conversation routes require `Authorization: Bearer <token>`.

## Verification

From `frontend`, run `npm run lint` and `npm run build`. From `backend`, run `python -m compileall app migrations tests` and `python -m unittest discover -s tests`. The API tests use an isolated in-memory SQLite database and mock external AI/vector calls. Run `alembic upgrade head` against a disposable or backed-up development database before starting the application. To verify the full user path, start PostgreSQL and Qdrant, configure Gemini and SMTP as needed, then register, upload a text PDF, wait for `ready`, ask a document question, submit a quiz, reopen conversation history, and delete a test document.

Production-like integration checks require reachable PostgreSQL and Qdrant services and a Gemini API key. No deployment is configured by this project.
