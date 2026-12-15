"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { Inter, Fraunces } from "next/font/google";
import { confirmPasswordReset, requestPasswordReset } from "@/lib/api";

const fraunces = Fraunces({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-display" });
const inter = Inter({ subsets: ["latin"], variable: "--font-body" });
const INK = "#10161F";
const GOLD = "#C9A227";

export default function ResetPasswordForm({ initialToken }: { initialToken: string }) {
  const [token, setToken] = useState(initialToken);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleRequest(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    setError("");
    try {
      const result = await requestPasswordReset(email);
      setMessage(result.message);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Impossible d’envoyer la demande.");
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirm(event: FormEvent) {
    event.preventDefault();
    if (password !== confirmation) {
      setError("Les mots de passe ne correspondent pas.");
      return;
    }
    setLoading(true);
    setMessage("");
    setError("");
    try {
      const result = await confirmPasswordReset(token, password);
      setMessage(result.message);
      setToken("");
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : "Impossible de modifier le mot de passe.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={`auth-layout ${fraunces.variable} ${inter.variable} font-[family-name:var(--font-body)]`}>
      <div className="flex min-h-screen">
        <div className="relative hidden w-[42%] flex-col justify-between p-12 lg:flex" style={{ backgroundColor: INK }}>
          <div className="h-2 w-2 rounded-full" style={{ backgroundColor: GOLD }} />
          <div>
            <div className="mb-6 h-[3px] w-10" style={{ backgroundColor: GOLD }} />
            <p className="font-[family-name:var(--font-display)] text-4xl font-medium leading-tight text-[#F7F4EC]">Retrouvez<br />votre espace.</p>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-[#9A9489]">Un lien sécurisé vous permettra de choisir un nouveau mot de passe.</p>
          </div>
          <p className="text-xs text-[#6E695F]">© {new Date().getFullYear()}</p>
        </div>
        <div className="flex flex-1 items-center justify-center bg-white px-6 py-12 sm:px-10">
          <div className="w-full max-w-sm">
            <div className="mb-8 h-[3px] w-10 lg:hidden" style={{ backgroundColor: GOLD }} />
            <h1 className="font-[family-name:var(--font-display)] text-3xl font-medium text-[#171412]">
              {token ? "Nouveau mot de passe" : "Mot de passe oublié ?"}
            </h1>
            <p className="mt-2 text-sm text-[#6B6B66]">
              {token ? "Choisissez un mot de passe d’au moins 8 caractères." : "Saisissez l’adresse e-mail associée à votre compte."}
            </p>
            {error && <div role="alert" className="mt-6 border-l-2 border-[#B3261E] bg-[#FBEAEA] px-4 py-3 text-sm text-[#7A1F1A]">{error}</div>}
            {message && <div role="status" className="mt-6 border-l-2 border-green-600 bg-green-50 px-4 py-3 text-sm text-green-800">{message}</div>}

            {!message.startsWith("Votre mot de passe a été modifié") && (
              <form onSubmit={token ? handleConfirm : handleRequest} className="mt-8 space-y-5">
                {token ? (
                  <>
                    <div>
                      <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-[#171412]">Nouveau mot de passe</label>
                      <input id="password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required disabled={loading} value={password} onChange={(event) => setPassword(event.target.value)} className="w-full rounded-md border border-[#DEDAD0] px-3.5 py-2.5 text-[#171412] outline-none transition focus:border-[#C9A227] focus:ring-2 focus:ring-[#C9A227]/30 disabled:bg-[#F7F5F1]" />
                    </div>
                    <div>
                      <label htmlFor="confirmation" className="mb-1.5 block text-sm font-medium text-[#171412]">Confirmer le mot de passe</label>
                      <input id="confirmation" type="password" autoComplete="new-password" minLength={8} maxLength={72} required disabled={loading} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="w-full rounded-md border border-[#DEDAD0] px-3.5 py-2.5 text-[#171412] outline-none transition focus:border-[#C9A227] focus:ring-2 focus:ring-[#C9A227]/30 disabled:bg-[#F7F5F1]" />
                    </div>
                  </>
                ) : (
                  <div>
                    <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-[#171412]">Adresse e-mail</label>
                    <input id="email" type="email" autoComplete="email" required disabled={loading} value={email} onChange={(event) => setEmail(event.target.value)} className="w-full rounded-md border border-[#DEDAD0] px-3.5 py-2.5 text-[#171412] outline-none transition focus:border-[#C9A227] focus:ring-2 focus:ring-[#C9A227]/30 disabled:bg-[#F7F5F1]" placeholder="vous@exemple.com" />
                  </div>
                )}
                <button type="submit" disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-md py-2.5 text-sm font-medium text-white transition disabled:opacity-70" style={{ backgroundColor: INK }}>
                  {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
                  {loading ? "Veuillez patienter…" : token ? "Modifier le mot de passe" : "Envoyer le lien"}
                </button>
              </form>
            )}

            <p className="mt-6 text-center text-sm text-[#6B6B66]">
              <Link href="/login" className="font-medium text-[#171412] underline-offset-2 hover:underline">Retour à la connexion</Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
