"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, History as HistoryIcon, Loader2 } from "lucide-react";
import { getToken } from "@/lib/auth";
import { getHistory } from "@/lib/api";

type QuizAttempt = Awaited<ReturnType<typeof getHistory>>[number];

export default function HistoryPage() {
  const router = useRouter();
  const [history, setHistory] = useState<QuizAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!getToken()) {
      router.push("/login");
      return;
    }
    async function load() {
      try {
        setHistory(await getHistory());
      } catch (loadError) {
        const message = loadError instanceof Error ? loadError.message : "Impossible de charger l’historique.";
        setError(message);
        if (message.includes("session a expiré")) router.push("/login");
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [router]);

  return (
    <main className="min-h-screen bg-[#FAF9F6] px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-5xl">
        <header className="mb-8 flex items-center gap-4">
          <button onClick={() => router.push("/dashboard")} aria-label="Retour au tableau de bord" className="rounded-lg border border-[#E5E2DA] bg-white p-2 text-[#171412] hover:bg-[#F3F1EB]">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-2xl font-semibold text-[#171412]">Historique des quiz</h1>
            <p className="text-sm text-[#6B6B66]">Vos résultats et votre progression</p>
          </div>
        </header>

        <section className="rounded-2xl bg-white p-5 shadow-sm sm:p-7">
          {loading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-[#C9A227]" /></div>
          ) : error ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>
          ) : history.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E5E2DA] py-12 text-center">
              <HistoryIcon className="mx-auto mb-3 h-8 w-8 text-[#C9A227]" />
              <p className="text-sm text-[#6B6B66]">Aucune tentative enregistrée pour le moment.</p>
            </div>
          ) : (
            <ul className="divide-y divide-[#F0EEE7]">
              {history.map((attempt) => (
                <li key={attempt.id} className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#171412]">{attempt.document_name}</p>
                    <p className="mt-1 text-xs text-[#6B6B66]">
                      {attempt.created_at ? new Date(attempt.created_at).toLocaleString("fr-FR") : "Date inconnue"} · Quiz #{attempt.quiz_id}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold text-[#171412]">{attempt.score}/{attempt.total_questions}</p>
                    <p className="text-xs font-medium text-[#A27B10]">{Math.round(attempt.percentage)} %</p>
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
