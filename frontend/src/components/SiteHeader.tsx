"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { getSessionAccount, logout } from "@/lib/api";

export default function SiteHeader({ tripTitle }: { tripTitle?: string }) {
  const pathname = usePathname();
  const [account, setAccount] = useState<{ email: string } | null>();
  const [failed, setFailed] = useState(false);

  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  async function handleLogout() {
    setLoggingOut(true);
    setLogoutError("");

    try {
      await logout();
      setAccount(null);
      window.location.replace("/");
    } catch (error) {
      setLogoutError(
        error instanceof Error ? error.message : "로그아웃에 실패했어요.",
      );
    } finally {
      setLoggingOut(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();

    getSessionAccount(controller.signal)
      .then(setAccount)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });

    return () => controller.abort();
  }, []);

  return (
    <header className="border-b border-slate-200 bg-white text-slate-900">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/" className="shrink-0 font-bold text-teal-800">
            흰천과바람
          </Link>

          {tripTitle && (
            <span className="truncate border-l border-slate-200 pl-3 font-semibold">
              {tripTitle}
            </span>
          )}
        </div>

        {account ? (
          <details className="relative min-w-0">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-2 py-1 text-sm hover:bg-slate-100 [&::-webkit-details-marker]:hidden">
              <span
                aria-hidden="true"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-teal-100 font-semibold text-teal-800"
              >
                {account.email.charAt(0).toUpperCase()}
              </span>
              <span title={account.email} className="truncate font-medium">
                {account.email}
              </span>
              <span aria-hidden="true" className="text-slate-500">
                ▾
              </span>
            </summary>

            <div className="absolute right-0 top-full z-50 mt-2 w-48 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100 disabled:opacity-50"
              >
                {loggingOut ? "로그아웃 중…" : "로그아웃"}
              </button>
              {logoutError && (
                <p role="alert" className="px-3 py-2 text-xs text-red-700">
                  {logoutError}
                </p>
              )}
            </div>
          </details>
        ) : (
          !failed && account === null ? (
            <details className="relative">
              <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 [&::-webkit-details-marker]:hidden">
                로그아웃
                <span aria-hidden="true">▾</span>
              </summary>

              <div className="absolute right-0 top-full z-50 mt-2 w-48 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
                <Link
                  href={{ pathname: "/login", query: { next: pathname } }}
                  className="block rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
                >
                  로그인
                </Link>
              </div>
            </details>
          ) : (
            <span role="status" className="text-sm text-slate-600">
              {failed ? "로그인 상태 확인 실패" : "확인 중…"}
            </span>
          )
        )}
      </div>
    </header>
  );
}
