"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Brain,
  Files,
  History,
  LayoutDashboard,
  MessageSquareText,
} from "lucide-react";

const navigation = [
  { href: "/dashboard", label: "Tableau de bord", icon: LayoutDashboard },
  { href: "/documents", label: "Mes documents", icon: Files },
  { href: "/chat", label: "Assistant IA", icon: MessageSquareText },
  { href: "/history", label: "Historique", icon: History },
] as const;

const publicRoutes = ["/login", "/register", "/forgot-password"];

function isCurrentRoute(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === href;
  if (href === "/documents") {
    return (
      pathname.startsWith("/documents") ||
      pathname.startsWith("/generate-quiz") ||
      pathname.startsWith("/quiz")
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function AppChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  const isPublic = publicRoutes.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );

  if (isPublic || pathname === "/") return <>{children}</>;

  return (
    <div className="workspace-frame min-h-screen">
      <aside className="workspace-sidebar" aria-label="Navigation principale">
        <Link href="/dashboard" className="workspace-brand">
          <span className="workspace-brand-mark">
            <Brain className="h-5 w-5" strokeWidth={2.2} />
          </span>
          <span className="min-w-0">
            <span className="block text-[15px] font-bold tracking-tight text-white">
              StudyMind <span className="text-[#F3C95B]">AI</span>
            </span>
            <span className="mt-0.5 block text-[11px] text-slate-400">
              Apprendre, à votre rythme
            </span>
          </span>
        </Link>

        <p className="workspace-nav-label">ESPACE D’APPRENTISSAGE</p>
        <nav className="workspace-nav">
          {navigation.map((item) => {
            const active = isCurrentRoute(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`workspace-nav-link${active ? " is-active" : ""}`}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} />
                <span>{item.label}</span>
                {active && <span className="workspace-active-dot" aria-hidden="true" />}
              </Link>
            );
          })}
        </nav>

        <div className="workspace-sidebar-footer">
          <div className="workspace-footer-mark">
            <Brain className="h-4 w-4" />
          </div>
          <p className="text-xs font-semibold text-slate-200">Un pas à la fois</p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
            Vos documents et vos révisions, réunis au même endroit.
          </p>
        </div>
      </aside>

      <div className="workspace-main">
        <header className="workspace-mobile-header">
          <Link href="/dashboard" className="workspace-mobile-brand">
            <span className="workspace-brand-mark">
              <Brain className="h-5 w-5" strokeWidth={2.2} />
            </span>
            <span className="text-sm font-bold tracking-tight text-slate-900">
              StudyMind <span className="text-[#A77910]">AI</span>
            </span>
          </Link>
          <nav className="workspace-mobile-nav" aria-label="Navigation principale">
            {navigation.map((item) => {
              const active = isCurrentRoute(pathname, item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`workspace-mobile-link${active ? " is-active" : ""}`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </header>
        <div className="workspace-content">{children}</div>
      </div>
    </div>
  );
}
