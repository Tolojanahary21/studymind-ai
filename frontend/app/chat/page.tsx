"use client";

import { FormEvent, KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, MessageSquareText, Plus, Send, Trash2, UserRound } from "lucide-react";
import { getToken } from "@/lib/auth";
import {
  ChatMessage,
  ConversationItem,
  createConversation,
  deleteConversation,
  getConversation,
  getConversations,
  sendChatMessage,
} from "@/lib/api";

export default function ChatPage() {
  const router = useRouter();
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(async () => {
    const data = await getConversations();
    setConversations(data);
    return data;
  }, []);

  useEffect(() => {
    if (!getToken()) {
      router.push("/login");
      return;
    }
    const requestedId = Number(new URLSearchParams(window.location.search).get("id"));
    async function load() {
      try {
        const items = await loadConversations();
        if (requestedId && items.some((item) => item.id === requestedId)) {
          const conversation = await getConversation(requestedId);
          setConversationId(conversation.id);
          setMessages(conversation.messages);
        }
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Impossible de charger vos conversations.");
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [loadConversations, router]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, sending]);

  async function openConversation(id: number) {
    setError(null);
    try {
      const conversation = await getConversation(id);
      setConversationId(conversation.id);
      setMessages(conversation.messages);
      window.history.replaceState(null, "", `/chat?id=${id}`);
    } catch (loadError) {
      const message = loadError instanceof Error ? loadError.message : "Impossible d’ouvrir cette conversation.";
      setError(message);
      if (message.includes("session a expiré")) router.push("/login");
    }
  }

  function startNewConversation() {
    setConversationId(null);
    setMessages([]);
    setQuestion("");
    setError(null);
    window.history.replaceState(null, "", "/chat");
  }

  async function removeConversation(id: number) {
    if (!window.confirm("Supprimer cette conversation et ses messages ?")) return;
    setDeletingId(id);
    setError(null);
    try {
      await deleteConversation(id);
      setConversations((items) => items.filter((item) => item.id !== id));
      if (conversationId === id) startNewConversation();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Impossible de supprimer la conversation.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleSend(event?: FormEvent) {
    event?.preventDefault();
    const prompt = question.trim();
    if (!prompt || sending) return;
    setSending(true);
    setError(null);
    const pendingMessage: ChatMessage = {
      id: Date.now() * -1,
      role: "user",
      content: prompt,
      sources: [],
      created_at: new Date().toISOString(),
    };
    setMessages((items) => [...items, pendingMessage]);
    setQuestion("");
    let activeId = conversationId;
    try {
      if (!activeId) {
        const created = await createConversation();
        activeId = created.id;
        setConversationId(activeId);
        window.history.replaceState(null, "", `/chat?id=${activeId}`);
      }
      const answer = await sendChatMessage(activeId, prompt);
      setMessages((items) => [...items.filter((item) => item.id !== pendingMessage.id), pendingMessage, answer]);
      await loadConversations();
    } catch (sendError) {
      const message = sendError instanceof Error ? sendError.message : "Impossible d’envoyer votre question.";
      setError(message);
      if (message.includes("session a expiré")) router.push("/login");
      if (activeId) {
        try {
          const savedConversation = await getConversation(activeId);
          setMessages(savedConversation.messages);
          await loadConversations();
        } catch {
          setMessages((items) => items.filter((item) => item.id !== pendingMessage.id));
        }
      } else {
        setMessages((items) => items.filter((item) => item.id !== pendingMessage.id));
      }
    } finally {
      setSending(false);
    }
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void handleSend();
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF9F6]">
        <Loader2 className="h-8 w-8 animate-spin text-[#C9A227]" />
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-[#FAF9F6] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto flex min-h-[calc(100vh-3rem)] max-w-7xl flex-col">
        <header className="mb-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => router.push("/dashboard")}
              aria-label="Retour au tableau de bord"
              className="rounded-lg border border-[#E5E2DA] bg-white p-2 text-[#171412] transition-colors hover:bg-[#F3F1EB]"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-xl font-semibold text-[#171412]">Assistant StudyMind</h1>
              <p className="text-sm text-[#6B6B66]">Posez une question sur vos documents</p>
            </div>
          </div>
          <button
            onClick={startNewConversation}
            className="flex items-center gap-2 rounded-xl bg-[#171412] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#2a2521]"
          >
            <Plus className="h-4 w-4" />
            Nouvelle discussion
          </button>
        </header>

        {error && (
          <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="grid flex-1 gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="rounded-2xl border border-[#E5E2DA] bg-white p-4">
            <h2 className="mb-3 text-sm font-semibold text-[#171412]">Conversations récentes</h2>
            {conversations.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#E5E2DA] p-4 text-sm text-[#6B6B66]">
                Vos échanges apparaîtront ici.
              </p>
            ) : (
              <ul className="space-y-1">
                {conversations.map((conversation) => (
                  <li key={conversation.id} className="group flex items-center gap-1">
                    <button
                      onClick={() => void openConversation(conversation.id)}
                      className={`min-w-0 flex-1 rounded-lg px-3 py-2 text-left text-sm transition-colors ${conversation.id === conversationId ? "bg-[#FBF3DC] text-[#171412]" : "text-[#6B6B66] hover:bg-[#F7F5F1] hover:text-[#171412]"}`}
                    >
                      <span className="block truncate font-medium">{conversation.title}</span>
                      <span className="text-xs">{conversation.messages_count} message(s)</span>
                    </button>
                    <button
                      onClick={() => void removeConversation(conversation.id)}
                      disabled={deletingId === conversation.id}
                      aria-label={`Supprimer ${conversation.title}`}
                      className="rounded p-2 text-[#9A9489] opacity-0 transition hover:bg-red-50 hover:text-red-700 group-hover:opacity-100 focus:opacity-100 disabled:opacity-50"
                    >
                      {deletingId === conversation.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>

          <section className="flex min-h-[70vh] flex-col overflow-hidden rounded-2xl border border-[#E5E2DA] bg-white">
            <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
              {messages.length === 0 && (
                <div className="flex h-full min-h-[48vh] flex-col items-center justify-center px-6 text-center">
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FBF3DC] text-[#C9A227]">
                    <MessageSquareText className="h-7 w-7" />
                  </div>
                  <h2 className="text-lg font-semibold text-[#171412]">Que souhaitez-vous apprendre ?</h2>
                  <p className="mt-2 max-w-md text-sm leading-relaxed text-[#6B6B66]">
                    L’assistant recherche les passages utiles dans les PDF indexés et indique les documents utilisés.
                  </p>
                </div>
              )}

              {messages.map((message) => (
                <article key={message.id} className={`flex gap-3 ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                  {message.role === "assistant" && (
                    <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FBF3DC] text-[#A27B10]">
                      <MessageSquareText className="h-4 w-4" />
                    </div>
                  )}
                  <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${message.role === "user" ? "bg-[#171412] text-white" : "border border-[#E5E2DA] bg-[#FAF9F6] text-[#171412]"}`}>
                    <p className="whitespace-pre-wrap">{message.content}</p>
                    {message.role === "assistant" && message.sources.length > 0 && (
                      <div className="mt-4 border-t border-[#E5E2DA] pt-3">
                        <p className="mb-2 text-xs font-semibold text-[#6B6B66]">Sources consultées</p>
                        <ul className="space-y-1">
                          {Array.from(new Map(message.sources.map((source) => [source.document_id, source])).values()).map((source) => (
                            <li key={source.document_id}>
                              <button
                                onClick={() => router.push(`/documents/${source.document_id}/summary`)}
                                className="text-left text-xs font-medium text-[#8D6B0B] underline-offset-2 hover:underline"
                              >
                                {source.filename} · passage {source.chunk_index + 1}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                  {message.role === "user" && (
                    <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EAF2FF] text-[#2563EB]">
                      <UserRound className="h-4 w-4" />
                    </div>
                  )}
                </article>
              ))}
              {sending && (
                <div className="flex items-center gap-2 text-sm text-[#6B6B66]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#C9A227]" />
                  Recherche dans vos documents…
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            <form onSubmit={handleSend} className="border-t border-[#E5E2DA] p-4 sm:p-5">
              <div className="flex items-end gap-3 rounded-xl border border-[#DEDAD0] bg-white p-2 focus-within:border-[#C9A227] focus-within:ring-2 focus-within:ring-[#C9A227]/20">
                <textarea
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  disabled={sending}
                  maxLength={4000}
                  rows={2}
                  aria-label="Votre question"
                  placeholder="Posez une question sur vos documents…"
                  className="max-h-40 min-h-12 flex-1 resize-y bg-transparent px-2 py-2 text-sm text-[#171412] outline-none placeholder:text-[#9A9489] disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={sending || !question.trim()}
                  aria-label="Envoyer la question"
                  className="mb-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#171412] text-white transition-colors hover:bg-[#2a2521] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </button>
              </div>
              <p className="mt-2 text-xs text-[#9A9489]">Entrée pour envoyer · Maj + Entrée pour une nouvelle ligne</p>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}
