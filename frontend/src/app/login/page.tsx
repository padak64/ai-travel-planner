"use client";

import { useState, type FormEvent } from "react";

import { getCurrentAccount, login } from "@/lib/api";

export default function LoginPage() {
  const [accountEmail, setAccountEmail] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    setError("");
    setAccountEmail("");
    setSubmitting(true);

    try {
      await login(String(form.get("email")), String(form.get("password")));
      const account = await getCurrentAccount();
      setAccountEmail(account.email);
    } catch (err) {
      setError(err instanceof Error ? err.message : "로그인에 실패했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main>
      <h1>로그인</h1>
      <form onSubmit={handleSubmit}>
        <label>
          이메일
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          비밀번호
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        <button type="submit" disabled={submitting}>
          {submitting ? "로그인 중…" : "로그인"}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {accountEmail && (
        <p role="status">{accountEmail} 계정으로 로그인했어요.</p>
      )}
    </main>
  );
}
