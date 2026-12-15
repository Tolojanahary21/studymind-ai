"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Loader2, RotateCw } from "lucide-react";
import { getToken } from "@/lib/auth";
import { generateQuiz } from "@/lib/api";

export default function GenerateQuizPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const createQuiz = useCallback(async () => {
    if (!getToken()) {
      router.push("/login");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await generateQuiz(Number(params.id));
      router.replace(`/quiz/${data.quiz_id}`);
    } catch (generationError) {
      const message = generationError instanceof Error ? generationError.message : "Impossible de générer le quiz.";
      if (message.includes("session a expiré")) {
        router.push("/login");
        return;
      }
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [params.id, router]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void createQuiz();
  }, [createQuiz]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FAF9F6] px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-sm">
        {loading ? (
          <>
            <Loader2 className="mx-auto mb-4 h-10 w-10 animate-spin text-[#C9A227]" />
            <h1 className="text-lg font-semibold text-[#171412]">Génération du quiz…</h1>
            <p className="mt-2 text-sm text-[#6B6B66]">L’assistant prépare des questions à partir du document.</p>
          </>
        ) : (
          <>
            <AlertCircle className="mx-auto mb-4 h-10 w-10 text-red-600" />
            <h1 className="text-lg font-semibold text-[#171412]">Le quiz n’a pas pu être généré</h1>
            <p role="alert" className="mt-2 text-sm text-[#6B6B66]">{error}</p>
            <div className="mt-6 flex justify-center gap-3">
              <button onClick={() => router.push("/dashboard")} className="flex items-center gap-2 rounded-lg border border-[#E5E2DA] px-4 py-2 text-sm text-[#171412] hover:bg-[#F3F1EB]">
                <ArrowLeft className="h-4 w-4" /> Retour
              </button>
              <button onClick={() => void createQuiz()} className="flex items-center gap-2 rounded-lg bg-[#171412] px-4 py-2 text-sm text-white hover:bg-[#2a2521]">
                <RotateCw className="h-4 w-4" /> Réessayer
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
