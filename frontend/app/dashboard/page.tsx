'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  FileText,
  Brain,
  ListChecks,
  TrendingUp,
  LogOut,
  Upload,
  X,
  Trash2,
  MessageSquareText,
  History,
  FolderOpen,
  UserRound,
  Save,
} from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { getToken, logout as logoutHelper } from '@/lib/auth';
import { API_URL, deleteDocument, updateCurrentUser } from '@/lib/api';

// Types
interface CurrentUser {
  id: number;
  firstname: string;
  lastname: string;
  email: string;
}

interface RecentDocument {
  id: number;
  filename: string;
  created_at: string;
  character_count: number;
}

interface RecentAttempt {
  id: number;
  document_name: string;
  score: number;
  total_questions: number;
  percentage: number;
  created_at: string;
}

interface ProgressPoint {
  attempt: number;
  score: number;
}

interface DashboardStats {
  documents_count: number;
  quizzes_count: number;
  attempts_count: number;
  average_score: number;
  recent_documents: RecentDocument[];
  recent_attempts: RecentAttempt[];
  progress_data: ProgressPoint[];
}

// Config
// Helpers
function getInitials(firstname: string, lastname: string): string {
  const first = firstname?.[0] ?? '';
  const last = lastname?.[0] ?? '';
  return (first + last).toUpperCase() || '?';
}

function formatDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

// Main Component
export default function DashboardPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // State
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isUploadingPDF, setIsUploadingPDF] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showProfileEditor, setShowProfileEditor] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({ firstname: '', lastname: '', email: '' });
  const [success, setSuccess] = useState<string | null>(null);
  const [deletingDocumentId, setDeletingDocumentId] = useState<number | null>(null);

  // Load data on mount
  useEffect(() => {
    const token = getToken();

    if (!token) {
      router.push('/login');
      return;
    }

    async function loadDashboard() {
      try {
        const [statsRes, meRes] = await Promise.all([
          fetch(`${API_URL}/api/dashboard/stats`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(`${API_URL}/api/users/me`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);

        if (statsRes.status === 401 || meRes.status === 401) {
          logoutHelper();
          router.push('/login');
          return;
        }

        if (!statsRes.ok || !meRes.ok) {
          throw new Error('Impossible de charger le tableau de bord.');
        }

        const statsData: DashboardStats = await statsRes.json();
        const meData: CurrentUser = await meRes.json();

        setStats(statsData);
        setUser(meData);
        setProfileForm({ firstname: meData.firstname, lastname: meData.lastname, email: meData.email });
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Une erreur est survenue.'
        );
      } finally {
        setIsLoading(false);
      }
    }

    loadDashboard();
  }, [router]);

  // Upload PDF Handler
  async function handleUploadPDF(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setSuccess(null);
    setError(null);
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError('Sélectionnez un fichier PDF valide.');
      event.target.value = '';
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('Le fichier dépasse la taille maximale de 15 Mo.');
      event.target.value = '';
      return;
    }

    setIsUploadingPDF(true);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const token = getToken();
      if (!token) {
        setError('Token JWT manquant');
        return;
      }

      const response = await fetch(`${API_URL}/api/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      if (response.status === 401) {
        logoutHelper();
        router.push('/login');
        return;
      }

      if (!response.ok) {
        throw new Error('Erreur lors de l\'upload du PDF');
      }

      // Refresh the dashboard after the accepted upload.
      const statsToken = getToken();
      if (statsToken) {
        const statsRes = await fetch(`${API_URL}/api/dashboard/stats`, {
          headers: { Authorization: `Bearer ${statsToken}` },
        });

        if (statsRes.ok) {
          const updatedStats: DashboardStats = await statsRes.json();
          setStats(updatedStats);
        }
      }

      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }

      setSuccess('PDF ajouté. Son indexation est en cours.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur d\'upload');
    } finally {
      setIsUploadingPDF(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleDeleteDocument(documentId: number, filename: string) {
    if (!window.confirm(`Supprimer « ${filename} » et ses quiz ?`)) return;
    setDeletingDocumentId(documentId);
    setError(null);
    setSuccess(null);
    try {
      await deleteDocument(documentId);
      const token = getToken();
      if (!token) {
        router.push('/login');
        return;
      }
      const response = await fetch(`${API_URL}/api/dashboard/stats`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Le document a été supprimé, mais le tableau de bord ne s’est pas actualisé.');
      setStats(await response.json());
      setSuccess('Document supprimé.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de supprimer le document.');
    } finally {
      setDeletingDocumentId(null);
    }
  }

  async function handleSaveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingProfile(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await updateCurrentUser(profileForm);
      setUser(updated);
      setProfileForm({ firstname: updated.firstname, lastname: updated.lastname, email: updated.email });
      setShowProfileEditor(false);
      setSuccess('Profil mis à jour.');
    } catch (profileError) {
      const message = profileError instanceof Error ? profileError.message : 'Impossible de mettre à jour le profil.';
      setError(message);
      if (message.includes('session a expiré')) router.push('/login');
    } finally {
      setSavingProfile(false);
    }
  }

  // Logout Handler
  function handleLogoutClick() {
    setShowLogoutConfirm(true);
  }

  function handleConfirmLogout() {
    logoutHelper();
    router.push('/login');
  }

  // Loading state
  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF9F6]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#C9A227] border-t-transparent" />
          <p className="text-sm text-[#6B6B66]">Chargement de votre espace…</p>
        </div>
      </div>
    );
  }

  if (!stats || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF9F6] px-4">
        <div className="max-w-sm rounded-2xl bg-white p-8 text-center shadow-sm">
          <p className="font-medium text-[#171412]">
            {error ?? 'Impossible de charger vos données.'}
          </p>
          <button
            onClick={() => window.location.reload()}
            className="mt-4 rounded-lg bg-[#171412] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#2a2521]"
          >
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  const firstName = user.firstname;

  return (
    <div className="dashboard-page min-h-screen bg-[#FAF9F6]">
      <div className="mx-auto max-w-6xl px-6 py-10">
        {/* SECTION 1 — En-tête utilisateur */}
        <header className="mb-10 flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#171412] text-lg font-semibold text-white">
              {getInitials(user.firstname, user.lastname)}
            </div>
            <div>
              <h1 className="text-2xl font-semibold text-[#171412]">
                Bonjour {firstName} 👋
              </h1>
              <p className="text-sm text-[#6B6B66]">
                Bienvenue sur votre espace d&apos;apprentissage
              </p>
              <p className="text-xs text-[#6B6B66]">{user.email}</p>
            </div>
          </div>

          <div className="learning-orb" aria-hidden="true">
            <span className="learning-orb-core" />
            <span className="learning-orb-ring learning-orb-ring-one" />
            <span className="learning-orb-ring learning-orb-ring-two" />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setShowProfileEditor(true)}
              className="flex items-center gap-2 rounded-xl border border-[#E5E2DA] bg-white px-4 py-2 text-sm font-medium text-[#171412] shadow-sm transition-colors hover:bg-[#F3F1EB]"
            >
              <UserRound className="h-4 w-4" />
              Mon profil
            </button>
            <button
              onClick={() => router.push('/documents')}
              className="flex items-center gap-2 rounded-xl border border-[#E5E2DA] bg-white px-4 py-2 text-sm font-medium text-[#171412] shadow-sm transition-colors hover:bg-[#F3F1EB]"
            >
              <FolderOpen className="h-4 w-4" />
              Documents
            </button>
            <button
              onClick={() => router.push('/chat')}
              className="flex items-center gap-2 rounded-xl border border-[#E5E2DA] bg-white px-4 py-2 text-sm font-medium text-[#171412] shadow-sm transition-colors hover:bg-[#F3F1EB]"
            >
              <MessageSquareText className="h-4 w-4" />
              Assistant IA
            </button>
            <button
              onClick={() => router.push('/history')}
              className="flex items-center gap-2 rounded-xl border border-[#E5E2DA] bg-white px-4 py-2 text-sm font-medium text-[#171412] shadow-sm transition-colors hover:bg-[#F3F1EB]"
            >
              <History className="h-4 w-4" />
              Historique
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploadingPDF}
              className="flex items-center gap-2 rounded-xl bg-[#C9A227] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#b8931f] disabled:opacity-50"
            >
              <Upload className="h-4 w-4" />
              {isUploadingPDF ? 'Upload...' : 'Ajouter PDF'}
            </button>

            <button
              onClick={handleLogoutClick}
              className="flex items-center gap-2 rounded-xl border border-[#E5E2DA] bg-white px-4 py-2 text-sm font-medium text-[#171412] shadow-sm transition-colors hover:bg-[#F3F1EB]"
            >
              <LogOut className="h-4 w-4" />
              Déconnexion
            </button>
          </div>

          {/* Hidden file input */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf"
            onChange={handleUploadPDF}
            className="hidden"
            disabled={isUploadingPDF}
          />
        </header>

        {/* Message d'erreur d'upload */}
        {error && (
          <div className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}
        {success && (
          <div role="status" className="mb-6 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800">
            {success}
          </div>
        )}

        {/* SECTION 2 — Cartes statistiques */}
        <section className="mb-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            icon={<FileText className="h-5 w-5" />}
            label="Documents uploadés"
            value={stats.documents_count}
            accentBg="bg-[#EAF2FF]"
            accentText="text-[#2563EB]"
          />
          <StatCard
            icon={<Brain className="h-5 w-5" />}
            label="Quiz générés"
            value={stats.quizzes_count}
            accentBg="bg-[#F3EAFF]"
            accentText="text-[#7C3AED]"
          />
          <StatCard
            icon={<ListChecks className="h-5 w-5" />}
            label="Quiz réalisés"
            value={stats.attempts_count}
            accentBg="bg-[#EAFBF1]"
            accentText="text-[#15803D]"
          />
          <StatCard
            icon={<TrendingUp className="h-5 w-5" />}
            label="Score moyen"
            value={`${Math.round(stats.average_score)} %`}
            accentBg="bg-[#FBF3DC]"
            accentText="text-[#C9A227]"
          />
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* SECTION 3 — Activité récente */}
          <section className="rounded-2xl bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-base font-semibold text-[#171412]">
              Activité récente
            </h2>

            {stats.recent_documents.length === 0 ? (
              <EmptyState message="Aucun document pour le moment. Importez votre premier PDF pour commencer." />
            ) : (
              <ul className="flex flex-col divide-y divide-[#F0EEE7]">
                {stats.recent_documents.map((doc) => (
                  <li
                    key={doc.id}
                    className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#171412]">
                        {doc.filename}
                      </p>
                      <p className="text-xs text-[#6B6B66]">
                        Ajouté le {formatDate(doc.created_at)} ·{' '}
                        {doc.character_count.toLocaleString('fr-FR')} caractères
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => router.push(`/documents/${doc.id}/summary`)}
                        className="rounded-lg border border-[#E5E2DA] px-3 py-1.5 text-xs font-medium text-[#171412] transition-colors hover:bg-[#F3F1EB]"
                      >
                        Résumé
                      </button>
                      <button
                        onClick={() => router.push(`/generate-quiz/${doc.id}`)}
                        className="rounded-lg bg-[#171412] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#2a2521]"
                      >
                        Quiz
                      </button>
                      <button
                        onClick={() => handleDeleteDocument(doc.id, doc.filename)}
                        disabled={deletingDocumentId === doc.id}
                        aria-label={`Supprimer ${doc.filename}`}
                        title="Supprimer le document"
                        className="rounded-lg border border-[#E5E2DA] px-2 py-1.5 text-xs text-[#6B6B66] transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                      >
                        {deletingDocumentId === doc.id ? (
                          <span className="block h-4 w-4 animate-spin rounded-full border-2 border-red-300 border-t-transparent" />
                        ) : (
                          <Trash2 className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* SECTION 4 — Historique des quiz */}
          <section className="rounded-2xl bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-base font-semibold text-[#171412]">
              Historique des quiz
            </h2>

            {stats.recent_attempts.length === 0 ? (
              <EmptyState message="Aucune tentative enregistrée pour le moment. Lancez un quiz pour suivre votre progression." />
            ) : (
              <ul className="flex flex-col divide-y divide-[#F0EEE7]">
                {stats.recent_attempts.map((attempt) => (
                  <li
                    key={attempt.id}
                    className="flex items-center justify-between gap-3 py-4 first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#171412]">
                        {attempt.document_name}
                      </p>
                      <p className="text-xs text-[#6B6B66]">
                        {formatDate(attempt.created_at)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold text-[#171412]">
                        {attempt.score}/{attempt.total_questions}
                      </p>
                      <p className="text-xs font-medium text-[#C9A227]">
                        {Math.round(attempt.percentage)} %
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* SECTION 5 — Statistiques visuelles */}
        <section className="mt-6 rounded-2xl bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-base font-semibold text-[#171412]">
            Évolution des scores
          </h2>

          {stats.progress_data.length === 0 ? (
            <EmptyState message="Pas encore assez de données pour afficher une tendance." />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={stats.progress_data}
                  margin={{ top: 10, right: 16, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#F0EEE7" />
                  <XAxis
                    dataKey="attempt"
                    tick={{ fill: '#6B6B66', fontSize: 12 }}
                    axisLine={{ stroke: '#E5E2DA' }}
                    tickLine={false}
                    label={{
                      value: 'Tentatives',
                      position: 'insideBottom',
                      offset: -5,
                      fill: '#6B6B66',
                      fontSize: 12,
                    }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    ticks={[0, 20, 40, 60, 80, 100]}
                    tick={{ fill: '#6B6B66', fontSize: 12 }}
                    axisLine={{ stroke: '#E5E2DA' }}
                    tickLine={false}
                    label={{
                      value: 'Score (%)',
                      angle: -90,
                      position: 'insideLeft',
                      fill: '#6B6B66',
                      fontSize: 12,
                    }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E5E2DA',
                      borderRadius: '12px',
                      fontSize: '13px',
                    }}
                    formatter={(value) => [`${Number(value ?? 0)}%`, 'Score']}
                    labelFormatter={(label) => `Tentative #${label}`}
                  />
                  <Line
                    type="monotone"
                    dataKey="score"
                    stroke="#C9A227"
                    strokeWidth={2.5}
                    dot={{ fill: '#C9A227', r: 4 }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* LOGOUT CONFIRMATION MODAL */}
      {showProfileEditor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 px-4">
          <form onSubmit={handleSaveProfile} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-lg">
            <h2 className="mb-5 text-lg font-semibold text-[#171412]">Modifier mon profil</h2>
            {error && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <div className="space-y-4">
              <label className="block text-sm font-medium text-[#171412]">
                Prénom
                <input required maxLength={80} value={profileForm.firstname} onChange={(event) => setProfileForm({ ...profileForm, firstname: event.target.value })} className="mt-1.5 w-full rounded-md border border-[#DEDAD0] px-3.5 py-2.5 outline-none focus:border-[#C9A227] focus:ring-2 focus:ring-[#C9A227]/30" />
              </label>
              <label className="block text-sm font-medium text-[#171412]">
                Nom
                <input required maxLength={80} value={profileForm.lastname} onChange={(event) => setProfileForm({ ...profileForm, lastname: event.target.value })} className="mt-1.5 w-full rounded-md border border-[#DEDAD0] px-3.5 py-2.5 outline-none focus:border-[#C9A227] focus:ring-2 focus:ring-[#C9A227]/30" />
              </label>
              <label className="block text-sm font-medium text-[#171412]">
                Adresse e-mail
                <input required type="email" value={profileForm.email} onChange={(event) => setProfileForm({ ...profileForm, email: event.target.value })} className="mt-1.5 w-full rounded-md border border-[#DEDAD0] px-3.5 py-2.5 outline-none focus:border-[#C9A227] focus:ring-2 focus:ring-[#C9A227]/30" />
              </label>
            </div>
            <div className="mt-6 flex gap-3">
              <button type="button" onClick={() => { setShowProfileEditor(false); setError(null); }} className="flex-1 rounded-lg border border-[#E5E2DA] px-4 py-2 text-sm font-medium text-[#171412] hover:bg-[#F3F1EB]">
                Annuler
              </button>
              <button type="submit" disabled={savingProfile} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#171412] px-4 py-2 text-sm font-medium text-white hover:bg-[#2a2521] disabled:opacity-60">
                {savingProfile ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <Save className="h-4 w-4" />}
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {showLogoutConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
          <div className="mx-4 max-w-sm rounded-2xl bg-white p-6 shadow-lg sm:mx-0">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#171412]">
                Confirmer la déconnexion
              </h3>
              <button
                onClick={() => setShowLogoutConfirm(false)}
                className="text-[#6B6B66] hover:text-[#171412]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mb-6 text-sm text-[#6B6B66]">
              Êtes-vous sûr de vouloir vous déconnecter? Vous devrez vous
              reconnecter pour accéder à votre espace.
            </p>

            <div className="flex gap-3">
              <button
                onClick={() => setShowLogoutConfirm(false)}
                className="flex-1 rounded-lg border border-[#E5E2DA] px-4 py-2 text-sm font-medium text-[#171412] transition-colors hover:bg-[#F3F1EB]"
              >
                Annuler
              </button>
              <button
                onClick={handleConfirmLogout}
                className="flex-1 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700"
              >
                Déconnexion
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Sous-composants
function StatCard({
  icon,
  label,
  value,
  accentBg,
  accentText,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  accentBg: string;
  accentText: string;
}) {
  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
      <div
        className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl ${accentBg} ${accentText}`}
      >
        {icon}
      </div>
      <p className="text-2xl font-semibold text-[#171412]">{value}</p>
      <p className="text-sm text-[#6B6B66]">{label}</p>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-dashed border-[#E5E2DA] py-10 text-center">
      <p className="text-sm text-[#6B6B66]">{message}</p>
    </div>
  );
}
