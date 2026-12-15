"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, BookOpenText, Brain, FileText, Loader2, RotateCw, Trash2 } from "lucide-react";
import { getToken } from "@/lib/auth";
import { deleteDocument, DocumentItem, getDocuments, reindexDocument } from "@/lib/api";

const statusLabel: Record<DocumentItem["processing_status"], string> = {
  pending: "En attente d’indexation",
  processing: "Indexation en cours",
  ready: "Prêt pour l’assistant",
  failed: "Indexation échouée",
};

export default function DocumentsPage() {
  const router = useRouter();
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setDocuments(await getDocuments());
  }, []);

  useEffect(() => {
    if (!getToken()) {
      router.push("/login");
      return;
    }
    async function load() {
      try {
        await refresh();
      } catch (loadError) {
        const message = loadError instanceof Error ? loadError.message : "Impossible de charger vos documents.";
        setError(message);
        if (message.includes("session a expiré")) router.push("/login");
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [refresh, router]);

  const isIndexing = documents.some((document) => ["pending", "processing"].includes(document.processing_status));
  useEffect(() => {
    if (!isIndexing) return;
    const timer = window.setInterval(() => {
      void refresh().catch((pollError) => {
        setError(pollError instanceof Error ? pollError.message : "Impossible d’actualiser l’état des documents.");
      });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [isIndexing, refresh]);

  async function remove(id: number, filename: string) {
    if (!window.confirm(`Supprimer « ${filename} » et ses quiz ?`)) return;
    setBusyId(id);
    setError(null);
    setSuccess(null);
    try {
      await deleteDocument(id);
      await refresh();
      setSuccess("Document supprimé.");
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Impossible de supprimer le document.");
    } finally {
      setBusyId(null);
    }
  }

  async function retryIndexing(id: number) {
    setBusyId(id);
    setError(null);
    setSuccess(null);
    try {
      await reindexDocument(id);
      await refresh();
      setSuccess("Indexation relancée.");
    } catch (indexError) {
      setError(indexError instanceof Error ? indexError.message : "Impossible de relancer l’indexation.");
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-[#FAF9F6]"><Loader2 className="h-8 w-8 animate-spin text-[#C9A227]" /></div>;
  }

  return (
    <main className="min-h-screen bg-[#FAF9F6] px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-5xl">
        <header className="mb-8 flex items-center gap-4">
          <button onClick={() => router.push("/dashboard")} aria-label="Retour au tableau de bord" className="rounded-lg border border-[#E5E2DA] bg-white p-2 text-[#171412] hover:bg-[#F3F1EB]">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-2xl font-semibold text-[#171412]">Mes documents</h1>
            <p className="text-sm text-[#6B6B66]">Vos PDF et leur état d’indexation</p>
          </div>
        </header>

        {error && <div role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
        {success && <div role="status" className="mb-5 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800">{success}</div>}

        <section className="rounded-2xl bg-white p-5 shadow-sm sm:p-7">
          {documents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E5E2DA] py-12 text-center">
              <FileText className="mx-auto mb-3 h-8 w-8 text-[#C9A227]" />
              <p className="text-sm text-[#6B6B66]">Aucun document. Ajoutez un PDF depuis le tableau de bord.</p>
            </div>
          ) : (
            <ul className="divide-y divide-[#F0EEE7]">
              {documents.map((document) => (
                <li key={document.id} className="flex flex-col gap-4 py-5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#171412]">{document.filename}</p>
                    <p className="mt-1 text-xs text-[#6B6B66]">{document.characters.toLocaleString("fr-FR")} caractères · {statusLabel[document.processing_status] ?? document.processing_status}</p>
                    {document.processing_error && <p className="mt-1 text-xs text-red-700">{document.processing_error}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button onClick={() => router.push(`/documents/${document.id}/summary`)} className="flex items-center gap-1.5 rounded-lg border border-[#E5E2DA] px-3 py-2 text-xs font-medium text-[#171412] hover:bg-[#F3F1EB]">
                      <BookOpenText className="h-4 w-4" /> Résumé
                    </button>
                    <button onClick={() => router.push(`/generate-quiz/${document.id}`)} className="flex items-center gap-1.5 rounded-lg bg-[#171412] px-3 py-2 text-xs font-medium text-white hover:bg-[#2a2521]">
                      <Brain className="h-4 w-4" /> Générer un quiz
                    </button>
                    {["failed", "pending"].includes(document.processing_status) && (
                      <button onClick={() => void retryIndexing(document.id)} disabled={busyId === document.id} className="flex items-center gap-1.5 rounded-lg border border-[#E5E2DA] px-3 py-2 text-xs font-medium text-[#6B6B66] hover:bg-[#F3F1EB] disabled:opacity-50">
                        {busyId === document.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCw className="h-4 w-4" />}
                        Relancer l’indexation
                      </button>
                    )}
                    <button onClick={() => void remove(document.id, document.filename)} disabled={busyId === document.id} aria-label={`Supprimer ${document.filename}`} className="rounded-lg border border-[#E5E2DA] p-2 text-[#6B6B66] hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50">
                      {busyId === document.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
