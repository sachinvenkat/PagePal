"use client";

import { FormEvent, useState } from "react";
import { ArrowRight, BookOpen, Sparkles } from "lucide-react";

import { apiRequest, User } from "@/lib/api";

type AuthPanelProps = {
  onAuthenticated: (user: User) => void;
};

export default function AuthPanel({ onAuthenticated }: AuthPanelProps) {
  const [isRegistering, setIsRegistering] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);
    try {
      const user = await apiRequest<User>(
        isRegistering ? "/api/v1/auth/register/" : "/api/v1/auth/login/",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        },
      );
      onAuthenticated(user);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Your account could not be accessed.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-[var(--page)] lg:grid-cols-[1.05fr_0.95fr]">
      <section className="flex flex-col justify-between bg-[#193d31] px-7 py-8 text-white sm:px-12 lg:px-16 lg:py-12">
        <a href="#" className="flex w-fit items-center gap-3">
          <span className="grid size-10 place-items-center rounded-2xl bg-[var(--lime)] text-[var(--green-dark)]">
            <BookOpen size={20} />
          </span>
          <span className="text-xl font-semibold tracking-[-0.04em]">pageflow</span>
        </a>

        <div className="my-16 max-w-xl">
          <p className="mb-5 flex items-center gap-2 text-xs font-semibold tracking-[0.14em] text-[#c7dfb3]">
            <Sparkles size={15} />
            YOUR READING RHYTHM, REIMAGINED
          </p>
          <h1 className="text-4xl font-semibold leading-[1.08] tracking-[-0.055em] sm:text-6xl">
            Read a little.
            <br />
            Learn a lot.
          </h1>
          <p className="mt-6 max-w-md text-sm leading-7 text-[#c2d6c6] sm:text-base">
            Bring your PDFs and articles into one quiet reading space. Find a
            pace that works for you, and watch your finish line adjust as you
            learn.
          </p>
        </div>

        <p className="text-xs text-[#c2d6c6]">
          A steadier way to make progress on what matters.
        </p>
      </section>

      <section className="flex items-center justify-center px-5 py-12 sm:px-10">
        <form
          onSubmit={submit}
          className="w-full max-w-[420px] rounded-[28px] border border-[var(--line)] bg-white p-6 shadow-[0_16px_50px_rgba(27,50,37,0.07)] sm:p-9"
        >
          <p className="mb-2 text-xs font-semibold tracking-[0.14em] text-[var(--green)]">
            YOUR PERSONAL LIBRARY
          </p>
          <h2 className="text-2xl font-semibold tracking-[-0.05em]">
            {isRegistering ? "Create your space" : "Welcome back"}
          </h2>
          <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
            {isRegistering
              ? "Create an account to keep your documents and reading progress private."
              : "Sign in to pick up where you left off."}
          </p>

          <label className="mt-7 block">
            <span className="mb-2 block text-xs font-semibold text-[#56625a]">
              Email
            </span>
            <input
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-12 w-full rounded-xl border border-[var(--line)] px-3 text-sm outline-none transition focus:border-[var(--green)]"
              placeholder="you@example.com"
            />
          </label>
          <label className="mt-4 block">
            <span className="mb-2 block text-xs font-semibold text-[#56625a]">
              Password
            </span>
            <input
              type="password"
              autoComplete={isRegistering ? "new-password" : "current-password"}
              required
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="h-12 w-full rounded-xl border border-[var(--line)] px-3 text-sm outline-none transition focus:border-[var(--green)]"
              placeholder="At least 8 characters"
            />
          </label>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-xl bg-red-50 px-3 py-2.5 text-xs leading-5 text-red-700"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--green)] text-sm font-semibold text-white transition hover:bg-[var(--green-dark)] disabled:opacity-60"
          >
            {isSubmitting
              ? "One moment…"
              : isRegistering
                ? "Create account"
                : "Sign in"}
            {!isSubmitting && <ArrowRight size={16} />}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsRegistering((current) => !current);
              setError("");
            }}
            className="mt-5 w-full text-center text-xs text-[#69756e] transition hover:text-[var(--green)]"
          >
            {isRegistering
              ? "Already have an account? Sign in"
              : "New to Pageflow? Create an account"}
          </button>
          <p className="mt-6 border-t border-[var(--line)] pt-5 text-center text-[10px] leading-5 text-[var(--muted)]">
            Your documents are private to your account. Use material you have
            permission to read.
          </p>
        </form>
      </section>
    </main>
  );
}
