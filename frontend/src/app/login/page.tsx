"use client";

import { useState, type FormEvent } from "react";

import { getCurrentAccount, login } from "@/lib/api";

export default function LoginPage() {
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    setError("");
    setSubmitting(true);

    try {
      await login(String(form.get("email")), String(form.get("password")));
      await getCurrentAccount();

      const next = new URLSearchParams(window.location.search).get("next");
      const destination = new URL(next || "/", window.location.origin);

      window.location.replace(
        destination.origin === window.location.origin &&
          destination.pathname !== "/login" &&
          destination.pathname !== "/login/"
          ? destination.href
          : "/",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "로그인에 실패했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-slate-100 px-4 py-10 text-slate-900">
      <section
        aria-labelledby="login-title"
        className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9"
      >
        <header className="mb-8">
          <p className="mb-3 text-sm font-semibold text-teal-800">
            흰천과바람
          </p>
          <h1 id="login-title" className="text-3xl font-bold tracking-tight">
            로그인
          </h1>
        </header>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="login-email" className="mb-2 block text-sm font-semibold">
              이메일
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="username"
              required
              className="min-h-12 w-full rounded-xl border border-slate-400 bg-white px-4 py-3 text-base focus:border-teal-700 focus:outline-2 focus:outline-offset-2 focus:outline-teal-700"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-2 block text-sm font-semibold"
            >
              비밀번호
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              className="min-h-12 w-full rounded-xl border border-slate-400 bg-white px-4 py-3 text-base focus:border-teal-700 focus:outline-2 focus:outline-offset-2 focus:outline-teal-700"
            />
          </div>

          {error && (
            <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="min-h-12 w-full rounded-xl bg-teal-800 px-4 py-3 font-semibold text-white hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800 disabled:cursor-wait disabled:opacity-60"
          >
            {submitting ? "로그인 중…" : "로그인"}
          </button>
        </form>
      </section>
    </main>
  );
}
