"use client";

import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  ArrowRight,
  BookOpen,
  Clock3,
  FileText,
  Link2,
  LoaderCircle,
  LogOut,
  Plus,
  Sparkles,
  Upload,
} from "lucide-react";

import AuthPanel from "@/components/AuthPanel";
import {
  ApiError,
  ReadingDocument,
  User,
  apiRequest,
  importArticle,
  listDocuments,
  uploadPdf,
} from "@/lib/api";

const Reader = dynamic(() => import("@/components/Reader"), {
  ssr: false,
  loading: () => (
    <main className="grid min-h-screen place-items-center bg-[var(--page)] text-sm text-[#68766e]">
      Opening your reader…
    </main>
  ),
});

function formatDate(value: string) {
  const date = value.slice(0, 10);
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${date}T12:00:00`));
}

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [error, setError] = useState("");
  const [documents, setDocuments] = useState<ReadingDocument[]>([]);
  const [activeDocument, setActiveDocument] = useState<ReadingDocument | null>(null);
  const [articleUrl, setArticleUrl] = useState("");
  const [isImporting, setIsImporting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiRequest<User>("/api/v1/auth/me/")
      .then((currentUser) => {
        if (!cancelled) setUser(currentUser);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        if (caught instanceof ApiError && [401, 403].includes(caught.status)) {
          setUser(null);
          return;
        }
        setError(
          caught instanceof Error
            ? caught.message
            : "The Pageflow API could not be reached.",
        );
      })
      .finally(() => {
        if (!cancelled) setIsCheckingSession(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    listDocuments()
      .then((library) => {
        if (!cancelled) setDocuments(library);
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(
            caught instanceof Error
              ? caught.message
              : "Your library could not be loaded.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  async function handlePdfUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    const input = event.currentTarget;
    if (!file) return;
    setIsImporting(true);
    setError("");
    try {
      const document = await uploadPdf(file);
      setDocuments((current) => [document, ...current]);
      setActiveDocument(document);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "The PDF could not be imported.",
      );
    } finally {
      input.value = "";
      setIsImporting(false);
    }
  }

  async function handleArticleImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsImporting(true);
    setError("");
    try {
      const document = await importArticle(articleUrl);
      setDocuments((current) => [document, ...current]);
      setActiveDocument(document);
      setArticleUrl("");
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The article could not be imported.",
      );
    } finally {
      setIsImporting(false);
    }
  }

  async function handleSignOut() {
    try {
      await apiRequest<void>("/api/v1/auth/logout/", { method: "POST" });
      setDocuments([]);
      setUser(null);
      setActiveDocument(null);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "You could not be signed out.",
      );
    }
  }

  if (isCheckingSession) {
    return (
      <main className="grid min-h-screen place-items-center bg-[var(--page)] text-sm text-[#68766e]">
        <span className="flex items-center gap-2">
          <LoaderCircle size={17} className="animate-spin text-[var(--green)]" />
          Checking your Pageflow session…
        </span>
      </main>
    );
  }

  if (error && !user) {
    return (
      <main className="grid min-h-screen place-items-center bg-[var(--page)] p-6">
        <section className="max-w-md rounded-3xl border border-[var(--line)] bg-white p-7">
          <h1 className="text-lg font-semibold">Pageflow API unavailable</h1>
          <p role="alert" className="mt-2 text-sm leading-6 text-red-700">
            {error}
          </p>
          <p className="mt-3 text-xs leading-5 text-[var(--muted)]">
            Start Django with{" "}
            <code>python backend\manage.py runserver 127.0.0.1:8000</code> and
            refresh this page.
          </p>
        </section>
      </main>
    );
  }

  if (!user) {
    return (
      <AuthPanel
        onAuthenticated={(authenticatedUser) => {
          setUser(authenticatedUser);
          setError("");
        }}
      />
    );
  }

  if (activeDocument) {
    return (
      <Reader
        document={activeDocument}
        onBack={() => {
          setActiveDocument(null);
          void listDocuments()
            .then(setDocuments)
            .catch((caught: unknown) => {
              setError(
                caught instanceof Error
                  ? caught.message
                  : "Your library could not be refreshed.",
              );
            });
        }}
      />
    );
  }

  return (
    <main className="min-h-screen bg-[var(--page)]">
      <header className="border-b border-[var(--line)] bg-[var(--cream)]">
        <div className="mx-auto flex h-[72px] max-w-[1240px] items-center gap-3 px-5 sm:px-8">
          <span className="grid size-10 place-items-center rounded-2xl bg-[var(--green)] text-white">
            <BookOpen size={20} />
          </span>
          <span className="text-[19px] font-semibold tracking-[-0.04em]">pageflow</span>
          <span className="ml-2 hidden rounded-full bg-[#edf2e7] px-2.5 py-1 text-[10px] font-medium text-[#60764e] sm:inline-flex">
            PERSONAL LIBRARY
          </span>
          <div className="ml-auto hidden max-w-[200px] truncate text-xs text-[#78827c] sm:block">
            {user.email}
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="flex size-9 items-center justify-center rounded-xl border border-[var(--line)] bg-white text-[#68766e] transition hover:bg-[#f4f5f1]"
            aria-label="Sign out"
          >
            <LogOut size={15} />
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-[1240px] px-5 pb-16 pt-9 sm:px-8 sm:pt-12">
        <section className="mb-9 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-[0.14em] text-[var(--green)]">
              <Sparkles size={14} />
              YOUR READING RHYTHM
            </p>
            <h1 className="text-4xl font-semibold leading-tight tracking-[-0.055em] sm:text-[46px]">
              Make room for a little more learning.
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-[#748078]">
              Bring a PDF or article into your library. Set a pace for each read
              and let your finish date adapt as you make progress.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-[#718078]">
            <span className="grid size-8 place-items-center rounded-full bg-white text-[var(--green)]">
              <Clock3 size={15} />
            </span>
            Reading time is tracked automatically
          </div>
        </section>

        <section className="grid gap-4 lg:grid-cols-2">
          <label className="group flex min-h-[164px] cursor-pointer items-center gap-5 rounded-[24px] border border-dashed border-[#cbd8ca] bg-white p-6 transition hover:border-[#84a98f] hover:bg-[#fbfcf8] sm:p-8">
            <input
              type="file"
              accept=".pdf,application/pdf"
              className="sr-only"
              disabled={isImporting}
              onChange={(event) => void handlePdfUpload(event)}
            />
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#eaf2e7] text-[var(--green)] transition group-hover:bg-[#dfeedd]">
              {isImporting ? (
                <LoaderCircle size={21} className="animate-spin" />
              ) : (
                <Upload size={21} />
              )}
            </span>
            <span>
              <span className="flex items-center gap-2 text-base font-semibold tracking-[-0.03em]">
                Upload a PDF
                <FileText size={15} className="text-[#8d998e]" />
              </span>
              <span className="mt-1 block text-xs leading-5 text-[var(--muted)]">
                Private to your account · Up to 25 MB
              </span>
            </span>
            <ArrowRight size={17} className="ml-auto text-[#a2aba4]" />
          </label>

          <form
            onSubmit={handleArticleImport}
            className="flex min-h-[164px] flex-col justify-between rounded-[24px] border border-[var(--line)] bg-white p-6 sm:p-8"
          >
            <div className="flex items-center gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#f1f3ec] text-[var(--green)]">
                <Link2 size={21} />
              </span>
              <div>
                <h2 className="text-base font-semibold tracking-[-0.03em]">
                  Read an article
                </h2>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Import a public web page into your library.
                </p>
              </div>
            </div>
            <div className="mt-5 flex gap-2">
              <input
                type="url"
                required
                maxLength={2000}
                value={articleUrl}
                onChange={(event) => setArticleUrl(event.target.value)}
                placeholder="https://example.com/article"
                className="h-11 min-w-0 flex-1 rounded-xl border border-[var(--line)] px-3 text-xs outline-none transition focus:border-[var(--green)]"
              />
              <button
                type="submit"
                disabled={isImporting || !articleUrl}
                className="flex h-11 shrink-0 items-center gap-2 rounded-xl bg-[var(--green)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--green-dark)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isImporting ? "Importing…" : "Import"}
                <ArrowRight size={14} />
              </button>
            </div>
          </form>
        </section>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-xs leading-5 text-red-700"
          >
            {error}
          </p>
        )}

        <section className="mt-11">
          <div className="mb-5 flex items-end justify-between gap-4">
            <div>
              <p className="mb-1 text-[10px] font-semibold tracking-[0.15em] text-[var(--green)]">
                YOUR SPACE
              </p>
              <h2 className="text-2xl font-semibold tracking-[-0.045em]">
                Your library
              </h2>
            </div>
            <span className="rounded-full border border-[var(--line)] bg-white px-3 py-1.5 text-[10px] text-[#77827a]">
              {documents.length} {documents.length === 1 ? "document" : "documents"}
            </span>
          </div>

          {documents.length ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {documents.map((document) => {
                const progress = Math.min(
                  100,
                  Math.round((document.completed_units / document.total_units) * 100),
                );
                return (
                  <button
                    type="button"
                    key={document.id}
                    onClick={() => setActiveDocument(document)}
                    className="group rounded-[22px] border border-[var(--line)] bg-white p-5 text-left transition hover:-translate-y-0.5 hover:border-[#bfd0bf] hover:shadow-[0_10px_28px_rgba(27,50,37,0.06)]"
                  >
                    <div className="flex items-start gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#edf3e9] text-[var(--green)]">
                        {document.source_type === "pdf" ? (
                          <FileText size={18} />
                        ) : (
                          <BookOpen size={18} />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="line-clamp-2 min-h-10 text-sm font-semibold leading-5 tracking-[-0.02em]">
                          {document.title}
                        </h3>
                        <p className="mt-1 text-[10px] capitalize text-[var(--muted)]">
                          {document.source_type} · {document.total_units.toLocaleString()}{" "}
                          {document.unit}
                        </p>
                      </div>
                      <ArrowRight
                        size={15}
                        className="mt-1 shrink-0 text-[#9da69e] transition group-hover:translate-x-0.5 group-hover:text-[var(--green)]"
                      />
                    </div>
                    <div className="mt-5">
                      <div className="mb-2 flex items-center justify-between text-[10px] text-[#77827a]">
                        <span>Progress</span>
                        <span>{progress}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[#edf0e9]">
                        <div
                          className="h-full rounded-full bg-[var(--green)] transition-all"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>
                    <p className="mt-3 text-[10px] text-[#89938b]">
                      Added {formatDate(document.created_at)}
                    </p>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="grid min-h-[220px] place-items-center rounded-[24px] border border-dashed border-[#d6dfd5] bg-[#fafbf8] px-5 text-center">
              <div>
                <span className="mx-auto grid size-11 place-items-center rounded-2xl bg-white text-[var(--green)] shadow-sm">
                  <Plus size={19} />
                </span>
                <p className="mt-3 text-sm font-semibold">Your next good read starts here.</p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Upload a PDF or paste an article URL to get started.
                </p>
              </div>
            </div>
          )}
        </section>

        <footer className="mt-10 flex flex-col gap-2 border-t border-[#e5e8e1] pt-5 text-[10px] leading-5 text-[#7c887f] sm:flex-row sm:items-center sm:justify-between">
          <span>Progress and reading sessions stay private to your account.</span>
          <span>EPUB import and AI reading actions are planned next.</span>
        </footer>
      </div>
    </main>
  );
}
