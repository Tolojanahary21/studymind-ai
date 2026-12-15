import { getToken } from "@/lib/auth";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export interface DocumentItem {
  id: number;
  filename: string;
  characters: number;
  processing_status: "pending" | "processing" | "ready" | "failed";
  processing_error?: string | null;
  created_at?: string | null;
}

export interface MessageSource {
  document_id: number;
  filename: string;
  chunk_index: number;
}

export interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  sources: MessageSource[];
  created_at: string;
}

export interface ConversationItem {
  id: number;
  title: string;
  created_at: string;
  updated_at: string;
  messages_count: number;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new Error("Impossible de joindre le serveur. Vérifiez que le backend est démarré.");
  }

  if (!response.ok) {
    let message = `Erreur ${response.status}`;
    try {
      const data: { detail?: unknown } = await response.json();
      if (typeof data.detail === "string") message = data.detail;
      else if (Array.isArray(data.detail)) {
        message = data.detail
          .map((item: unknown) => typeof item === "object" && item !== null && "msg" in item && typeof item.msg === "string" ? item.msg : "")
          .filter(Boolean)
          .join(" · ");
      }
    } catch {
      // Keep the status message when the server response is not JSON.
    }
    if (response.status === 401) {
      localStorage.removeItem("token");
      throw new Error("Votre session a expiré. Connectez-vous à nouveau.");
    }
    throw new Error(message);
  }

  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function getCurrentUser() {
  return request<{ id: number; firstname: string; lastname: string; email: string }>("/api/users/me");
}

export function updateCurrentUser(profile: { firstname: string; lastname: string; email: string }) {
  return request<{ id: number; firstname: string; lastname: string; email: string }>("/api/users/me", {
    method: "PATCH",
    body: JSON.stringify(profile),
  });
}

export function uploadDocument(file: File) {
  const formData = new FormData();
  formData.append("file", file);
  return request<DocumentItem>("/api/documents/upload", { method: "POST", body: formData });
}

export function getDocuments() {
  return request<DocumentItem[]>("/api/documents");
}

export function deleteDocument(documentId: number) {
  return request<void>(`/api/documents/${documentId}`, { method: "DELETE" });
}

export function reindexDocument(documentId: number) {
  return request<{ id: number; processing_status: string }>(`/api/documents/${documentId}/index`, { method: "POST" });
}

export function getDocument(documentId: number) {
  return request<DocumentItem & { name: string; type: string }>(`/api/documents/${documentId}`);
}

export function generateSummary(documentId: number) {
  return request<{ document_id: number; title: string; summary: string }>(`/api/documents/${documentId}/summary`, {
    method: "POST",
  });
}

export function generateQuiz(documentId: number) {
  return request<{ quiz_id: number; document_id: number; questions_count: number }>(`/api/documents/${documentId}/quiz`, {
    method: "POST",
  });
}

export interface QuizQuestion {
  id: number;
  difficulty: string;
  question: string;
  choices: string[];
}

export interface QuizData {
  quiz_id: number;
  document_id: number;
  questions: QuizQuestion[];
}

export function getQuiz(quizId: number) {
  return request<QuizData>(`/api/quizzes/${quizId}`);
}

export function submitQuiz(quizId: number, answers: Record<number, string>) {
  return request<{
    attempt_id: number;
    score: number;
    total_questions: number;
    correct_answers: Record<number, string>;
  }>(`/api/quizzes/${quizId}/submit`, {
    method: "POST",
    body: JSON.stringify({ answers }),
  });
}

export function getHistory() {
  return request<Array<{
    id: number;
    quiz_id: number;
    document_name: string;
    score: number;
    total_questions: number;
    percentage: number;
    created_at: string | null;
  }>>("/api/quizzes/history");
}

export function getConversations() {
  return request<ConversationItem[]>("/api/conversations");
}

export function requestPasswordReset(email: string) {
  return request<{ message: string }>("/api/auth/password-reset/request", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function confirmPasswordReset(token: string, password: string) {
  return request<{ message: string }>("/api/auth/password-reset/confirm", {
    method: "POST",
    body: JSON.stringify({ token, password }),
  });
}

export function createConversation() {
  return request<{ id: number; title: string }>("/api/conversations", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function getConversation(id: number) {
  return request<{
    id: number;
    title: string;
    messages: ChatMessage[];
  }>(`/api/conversations/${id}`);
}

export function deleteConversation(id: number) {
  return request<void>(`/api/conversations/${id}`, { method: "DELETE" });
}

export function sendChatMessage(id: number, question: string) {
  return request<ChatMessage>(`/api/conversations/${id}/messages`, {
    method: "POST",
    body: JSON.stringify({ question }),
  });
}
