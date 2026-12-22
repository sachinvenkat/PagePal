"use client";

import {
  FormEvent,
  MouseEvent,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  BookOpen,
  Bookmark,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Highlighter,
  LoaderCircle,
  Pause,
  Play,
  Sparkles,
  Target,
} from "lucide-react";
import { Document as PdfDocument, Page as PdfPage, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

import {
  Annotation,
  DocumentForecast,
  GoalMode,
  ReadingDocument,
  ReadingDocumentDetail,
  apiRequest,
  documentForecast,
  downloadDocument,
  getDocument,
} from "@/lib/api";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

const daysOfWeek = [
  { value: 0, label: "M" },
  { value: 1, label: "T" },
  { value: 2, label: "W" },
  { value: 3, label: "T" },
  { value: 4, label: "F" },
  { value: 5, label: "S" },
  { value: 6, label: "S" },
];

type TextSelection = {
  text: string;
  page?: number;
  startOffset?: number;
  endOffset?: number;
  rectangles?: Array<{ x: number; y: number; width: number; height: number }>;
};

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${value}T12:00:00`));
}

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function renderHighlightedText(
  text: string,
  paragraphStart: number,
  annotations: Annotation[],
) {
  const marks = annotations
    .filter(
      (annotation) =>
        annotation.start_offset !== null &&
        annotation.end_offset !== null &&
        annotation.end_offset > paragraphStart &&
        annotation.start_offset < paragraphStart + text.length,
    )
    .sort((left, right) => (left.start_offset ?? 0) - (right.start_offset ?? 0));

  if (!marks.length) return text;

  const parts = [];
  let cursor = 0;
  for (const annotation of marks) {
    const start = Math.max(0, (annotation.start_offset ?? 0) - paragraphStart);
    const end = Math.min(text.length, (annotation.end_offset ?? 0) - paragraphStart);
    if (start > cursor) parts.push(text.slice(cursor, start));
    if (end > Math.max(start, cursor)) {
      parts.push(
        <mark
          key={`${annotation.id}-${start}`}
          className="rounded-[2px] bg-[#e7f3a8] px-0.5 text-inherit"
        >
          {text.slice(Math.max(start, cursor), end)}
        </mark>,
      );
      cursor = end;
    }
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

type ReaderProps = {
  document: ReadingDocument;
  onBack: () => void;
};

export default function Reader({ document: listedDocument, onBack }: ReaderProps) {
  const [detail, setDetail] = useState<ReadingDocumentDetail | null>(null);
  const [forecast, setForecast] = useState<DocumentForecast | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [pdfUrl, setPdfUrl] = useState("");
  const [page, setPage] = useState(listedDocument.current_page || 1);
  const [position, setPosition] = useState(listedDocument.current_position);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [selection, setSelection] = useState<TextSelection | null>(null);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [noteDraft, setNoteDraft] = useState("");
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [goalMode, setGoalMode] = useState<GoalMode>("minutes_per_day");
  const [minutesPerDay, setMinutesPerDay] = useState("30");
  const [unitsPerDay, setUnitsPerDay] = useState("8");
  const [targetDate, setTargetDate] = useState("");
  const [studyDays, setStudyDays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [isSavingGoal, setIsSavingGoal] = useState(false);
  const [pdfWidth, setPdfWidth] = useState(680);

  const contentPaneRef = useRef<HTMLDivElement>(null);
  const currentPositionRef = useRef(position);
  const sessionStartPosition = useRef(position);
  const pendingActiveSeconds = useRef(0);
  const lastInteraction = useRef(0);
  const pausedRef = useRef(false);
  const persistRef = useRef<(force?: boolean) => Promise<void>>(async () => {});
  const paragraphs = useMemo(() => {
    if (!detail) return [];
    let offset = 0;
    return detail.content.split(/\n{2,}/).map((text) => {
      const paragraph = { text, offset };
      offset += text.length + 2;
      return paragraph;
    });
  }, [detail]);

  const refreshForecast = useCallback(async () => {
    try {
      setForecast(await documentForecast(listedDocument.id));
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The completion forecast could not be loaded.",
      );
    }
  }, [listedDocument.id]);

  const saveReadingSession = useCallback(
    async (force = false) => {
      if (!detail) return;
      const seconds = pendingActiveSeconds.current;
      if (seconds < 6 || (!force && seconds < 60)) return;
      pendingActiveSeconds.current = 0;
      const endPosition = currentPositionRef.current;
      const startPosition = sessionStartPosition.current;

      try {
        await apiRequest(`/api/v1/documents/${detail.id}/progress/`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ position: endPosition }),
          keepalive: true,
        });
        await apiRequest(`/api/v1/documents/${detail.id}/sessions/`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            active_minutes: Math.max(0.1, seconds / 60),
            start_position: startPosition,
            end_position: endPosition,
          }),
          keepalive: true,
        });
        sessionStartPosition.current = endPosition;
        await refreshForecast();
      } catch (caught) {
        pendingActiveSeconds.current += seconds;
        setError(
          caught instanceof Error
            ? `Reading activity could not be saved: ${caught.message}`
            : "Reading activity could not be saved.",
        );
      }
    },
    [detail, refreshForecast],
  );
  useEffect(() => {
    persistRef.current = saveReadingSession;
  }, [saveReadingSession]);

  useEffect(() => {
    let cancelled = false;
    async function loadDocument() {
      setIsLoading(true);
      try {
        const loaded = await getDocument(listedDocument.id);
        if (cancelled) return;
        setDetail(loaded);
        setAnnotations(loaded.annotations);
        setPage(loaded.current_page);
        setPosition(loaded.current_position);
        currentPositionRef.current = loaded.current_position;
        sessionStartPosition.current = loaded.current_position;
        setGoalMode(loaded.goal_mode);
        setMinutesPerDay(String(loaded.goal_minutes_per_day));
        setUnitsPerDay(String(loaded.goal_units_per_day));
        setTargetDate(loaded.goal_target_date ?? "");
        setStudyDays(loaded.study_days);
        setForecast(await documentForecast(loaded.id));
      } catch (caught) {
        if (cancelled) return;
        setError(
          caught instanceof Error
            ? caught.message
            : "The document could not be opened.",
        );
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void loadDocument();
    return () => {
      cancelled = true;
    };
  }, [listedDocument.id]);

  useEffect(() => {
    if (listedDocument.source_type !== "pdf") return;
    let cancelled = false;
    let objectUrl = "";
    downloadDocument(listedDocument.id)
      .then((url) => {
        objectUrl = url;
        if (!cancelled) setPdfUrl(url);
        else URL.revokeObjectURL(url);
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(
            caught instanceof Error ? caught.message : "The PDF could not be loaded.",
          );
        }
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [listedDocument.id, listedDocument.source_type]);

  useEffect(() => {
    const pane = contentPaneRef.current;
    if (!pane || listedDocument.source_type !== "pdf") return;
    const observer = new ResizeObserver((entries) => {
      const available = Math.floor(entries[0].contentRect.width - 32);
      if (available > 0) setPdfWidth(Math.min(760, available));
    });
    observer.observe(pane);
    return () => observer.disconnect();
  }, [listedDocument.id, listedDocument.source_type]);

  useEffect(() => {
    if (!detail) return;
    const savePosition = window.setTimeout(async () => {
      try {
        await apiRequest(`/api/v1/documents/${detail.id}/progress/`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ position: currentPositionRef.current }),
          keepalive: true,
        });
      } catch (caught) {
        setError(
          caught instanceof Error
            ? `Reading position could not be saved: ${caught.message}`
            : "Reading position could not be saved.",
        );
      }
    }, 700);
    return () => window.clearTimeout(savePosition);
  }, [detail, position]);

  useEffect(() => {
    if (!detail) return;
    lastInteraction.current = Date.now();
    pausedRef.current = isPaused;
    const activity = () => {
      lastInteraction.current = Date.now();
    };
    const visibilityChange = () => {
      if (document.visibilityState === "hidden") {
        void persistRef.current(true);
      } else {
        lastInteraction.current = Date.now();
      }
    };
    const interval = window.setInterval(() => {
      const active =
        !pausedRef.current &&
        window.document.visibilityState === "visible" &&
        Date.now() - lastInteraction.current < 120_000;
      setIsActive(active);
      if (!active) return;
      pendingActiveSeconds.current += 5;
      setElapsedSeconds((current) => current + 5);
      if (pendingActiveSeconds.current >= 60) {
        void persistRef.current();
      }
    }, 5000);

    window.addEventListener("pointerdown", activity);
    window.addEventListener("keydown", activity);
    window.addEventListener("scroll", activity, true);
    window.document.addEventListener("visibilitychange", visibilityChange);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("pointerdown", activity);
      window.removeEventListener("keydown", activity);
      window.removeEventListener("scroll", activity, true);
      window.document.removeEventListener("visibilitychange", visibilityChange);
      void persistRef.current(true);
    };
  }, [detail, isPaused]);

  function setReaderPosition(nextPosition: number) {
    const bounded = Math.max(0, Math.min(listedDocument.total_units, nextPosition));
    currentPositionRef.current = bounded;
    setPosition(bounded);
  }

  function onArticleScroll() {
    const pane = contentPaneRef.current;
    if (!pane) return;
    const progress =
      (pane.scrollTop + pane.clientHeight) / Math.max(1, pane.scrollHeight);
    setReaderPosition(Math.floor(listedDocument.total_units * progress));
  }

  function handleSelection(event: MouseEvent<HTMLElement>) {
    const selected = window.getSelection();
    const text = selected?.toString().trim();
    if (!selected || !text || selected.rangeCount === 0) {
      setSelection(null);
      return;
    }
    const range = selected.getRangeAt(0);

    if (listedDocument.source_type === "article") {
      const startParagraph =
        range.startContainer.parentElement?.closest<HTMLElement>("[data-char-start]");
      const endParagraph =
        range.endContainer.parentElement?.closest<HTMLElement>("[data-char-start]");
      if (!startParagraph || !endParagraph || startParagraph !== endParagraph) {
        setError("For now, select text within a single article paragraph.");
        setSelection(null);
        return;
      }
      const prefix = range.cloneRange();
      prefix.selectNodeContents(startParagraph);
      prefix.setEnd(range.startContainer, range.startOffset);
      const leadingSpaces = range.toString().length - range.toString().trimStart().length;
      const startOffset =
        Number(startParagraph.dataset.charStart) + prefix.toString().length + leadingSpaces;
      setSelection({
        text,
        startOffset,
        endOffset: startOffset + text.length,
      });
      return;
    }

    const pageElement = event.currentTarget.querySelector<HTMLElement>(
      `[data-reading-page="${page}"]`,
    );
    if (!pageElement) {
      setSelection({ text, page });
      return;
    }
    const pageBounds = pageElement.getBoundingClientRect();
    const rectangles = Array.from(range.getClientRects())
      .map((rectangle) => ({
        x: Math.max(0, (rectangle.left - pageBounds.left) / pageBounds.width),
        y: Math.max(0, (rectangle.top - pageBounds.top) / pageBounds.height),
        width: Math.min(1, rectangle.width / pageBounds.width),
        height: Math.min(1, rectangle.height / pageBounds.height),
      }))
      .filter(
        (rectangle) =>
          rectangle.x + rectangle.width <= 1.01 &&
          rectangle.y + rectangle.height <= 1.01,
      );
    setSelection({ text, page, rectangles });
  }

  async function saveHighlight() {
    if (!detail || !selection) return;
    setIsSavingNote(true);
    setError("");
    try {
      const annotation = await apiRequest<Annotation>(
        `/api/v1/documents/${detail.id}/annotations/`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
          selected_text: selection.text,
            note: noteDraft,
          ...(selection.page === undefined ? {} : { page: selection.page }),
          ...(selection.startOffset === undefined
            ? {}
            : {
                start_offset: selection.startOffset,
                end_offset: selection.endOffset,
              }),
          ...(selection.rectangles === undefined
            ? {}
            : { rectangles: selection.rectangles }),
          }),
        },
      );
      setAnnotations((current) => [...current, annotation]);
      setDetail((current) =>
        current
          ? { ...current, annotations: [...current.annotations, annotation] }
          : current,
      );
      setSelection(null);
      setNoteDraft("");
      window.getSelection()?.removeAllRanges();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The highlight could not be saved.",
      );
    } finally {
      setIsSavingNote(false);
    }
  }

  async function saveGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    setIsSavingGoal(true);
    setError("");
    try {
      const updated = await apiRequest<ReadingDocumentDetail>(
        `/api/v1/documents/${detail.id}/goal/`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            goal_mode: goalMode,
            goal_minutes_per_day: Number(minutesPerDay),
            goal_units_per_day: Number(unitsPerDay),
            goal_target_date: goalMode === "finish_by" ? targetDate : null,
            study_days: studyDays,
          }),
        },
      );
      setDetail(updated);
      setForecast(await documentForecast(updated.id));
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The reading goal could not be saved.",
      );
    } finally {
      setIsSavingGoal(false);
    }
  }

  if (isLoading) {
    return (
      <main className="grid min-h-screen place-items-center bg-[var(--page)]">
        <div className="flex items-center gap-3 text-sm text-[#68766e]">
          <LoaderCircle className="animate-spin text-[var(--green)]" size={18} />
          Opening your document…
        </div>
      </main>
    );
  }

  if (!detail) {
    return (
      <main className="grid min-h-screen place-items-center bg-[var(--page)] p-6">
        <div className="max-w-md rounded-3xl border border-[var(--line)] bg-white p-7">
          <h1 className="text-lg font-semibold">Document unavailable</h1>
          <p role="alert" className="mt-2 text-sm leading-6 text-red-700">
            {error || "This document could not be opened."}
          </p>
          <button
            type="button"
            onClick={onBack}
            className="mt-5 rounded-xl bg-[var(--green)] px-4 py-2.5 text-sm font-semibold text-white"
          >
            Back to library
          </button>
        </div>
      </main>
    );
  }

  const percent = detail.total_units
    ? Math.round((position / detail.total_units) * 100)
    : 0;

  return (
    <main className="min-h-screen bg-[#f2f4f0]">
      <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-[66px] max-w-[1500px] items-center gap-3 px-4 sm:px-7">
          <button
            type="button"
            onClick={() => void saveReadingSession(true).then(onBack)}
            className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] text-[#56625a] transition hover:bg-[#f5f6f2]"
            aria-label="Back to library"
          >
            <ArrowLeft size={17} />
          </button>
          <span className="hidden size-9 shrink-0 place-items-center rounded-xl bg-[#eaf2e7] text-[var(--green)] sm:grid">
            <BookOpen size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-semibold">{detail.title}</h1>
            <p className="text-[10px] text-[var(--muted)]">
              {detail.source_type === "pdf" ? "PDF reader" : "Article reader"}
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-full bg-[#f1f5ec] px-3 py-2 text-[11px] font-medium text-[var(--green-dark)]">
            {isPaused ? (
              <Pause size={14} />
            ) : isActive ? (
              <span className="size-2 animate-pulse rounded-full bg-[#5d9b5f]" />
            ) : (
              <Clock3 size={14} />
            )}
            <span className="hidden sm:inline">
              {isPaused ? "Paused" : isActive ? "Reading" : "Idle"}
            </span>
            {formatTime(elapsedSeconds)}
          </div>
          <button
            type="button"
            onClick={() => {
              setIsPaused((current) => !current);
              lastInteraction.current = Date.now();
              void saveReadingSession(true);
            }}
            className="grid size-9 shrink-0 place-items-center rounded-xl text-[#647067] transition hover:bg-[#f2f4f0]"
            aria-label={isPaused ? "Resume reading timer" : "Pause reading timer"}
          >
            {isPaused ? <Play size={16} /> : <Pause size={16} />}
          </button>
          <span className="hidden items-center gap-2 rounded-xl border border-[var(--line)] px-3 py-2 text-[11px] text-[#617067] sm:flex">
            {detail.unit === "pages" ? `Page ${page} of ${detail.total_units}` : `${position} / ${detail.total_units} words`}
          </span>
        </div>
        <div className="h-[3px] bg-[#edf0e9]">
          <div
            className="h-full bg-[var(--green)] transition-[width]"
            style={{ width: `${percent}%` }}
          />
        </div>
      </header>

      <div className="mx-auto grid max-w-[1500px] gap-4 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_310px]">
        <section className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#69756e]">
              {detail.source_type === "pdf"
                ? "Your page position saves as you move through the document."
                : "Your word position saves as you read through the article."}
            </p>
            {detail.source_type === "pdf" && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => {
                    const next = Math.max(1, page - 1);
                    setPage(next);
                    setReaderPosition(next);
                  }}
                  className="grid size-8 place-items-center rounded-lg border border-[var(--line)] bg-white disabled:opacity-40"
                  aria-label="Previous PDF page"
                >
                  <ChevronLeft size={17} />
                </button>
                <span className="min-w-[80px] text-center text-xs text-[#69756e]">
                  Page {page} / {detail.total_units}
                </span>
                <button
                  type="button"
                  disabled={page >= detail.total_units}
                  onClick={() => {
                    const next = Math.min(detail.total_units, page + 1);
                    setPage(next);
                    setReaderPosition(next);
                  }}
                  className="grid size-8 place-items-center rounded-lg border border-[var(--line)] bg-white disabled:opacity-40"
                  aria-label="Next PDF page"
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            )}
          </div>

          {selection && (
            <div className="sticky top-[74px] z-10 mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-[#dfe7d9] bg-[#fbfcf8] p-3 shadow-sm">
              <span className="mr-auto flex items-center gap-2 text-xs font-semibold text-[var(--green-dark)]">
                <Highlighter size={15} />
                Text selected
              </span>
              <button
                type="button"
                disabled
                title="AI explain actions are the next feature milestone."
                className="rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-xs text-[#9aa39b]"
              >
                Explain
              </button>
              <button
                type="button"
                disabled
                title="AI summaries are the next feature milestone."
                className="rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-xs text-[#9aa39b]"
              >
                Summarize
              </button>
              <input
                type="text"
                maxLength={10000}
                value={noteDraft}
                onChange={(event) => setNoteDraft(event.target.value)}
                placeholder="Add a note (optional)"
                aria-label="Optional highlight note"
                className="h-9 min-w-[140px] flex-1 rounded-lg border border-[var(--line)] bg-white px-2.5 text-xs outline-none focus:border-[var(--green)]"
              />
              <button
                type="button"
                onClick={() => void saveHighlight()}
                disabled={isSavingNote}
                className="flex items-center gap-1.5 rounded-lg bg-[var(--green)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
              >
                <Bookmark size={13} />
                {isSavingNote ? "Saving…" : "Save highlight"}
              </button>
              <button
                type="button"
                onClick={() => setSelection(null)}
                className="rounded-lg px-2 py-2 text-xs text-[#77827a]"
              >
                Dismiss
              </button>
            </div>
          )}

          <div
            ref={contentPaneRef}
            onMouseUp={handleSelection}
            onScroll={detail.source_type === "article" ? onArticleScroll : undefined}
            className={`min-h-[68vh] overflow-auto rounded-[22px] border border-[var(--line)] bg-white shadow-[0_8px_28px_rgba(27,50,37,0.035)] ${
              detail.source_type === "article"
                ? "max-h-[calc(100vh-190px)]"
                : "flex justify-center p-3 sm:p-7"
            }`}
          >
            {detail.source_type === "pdf" ? (
              pdfUrl ? (
                <div className="mx-auto max-w-full">
                  <Suspense
                    fallback={
                      <div className="flex min-h-[68vh] items-center justify-center gap-3 text-sm text-[#69756e]">
                        <LoaderCircle className="animate-spin text-[var(--green)]" size={18} />
                        Loading PDF…
                      </div>
                    }
                  >
                    <PdfDocument
                      file={pdfUrl}
                      loading={
                        <div className="flex min-h-[68vh] items-center justify-center gap-3 text-sm text-[#69756e]">
                          <LoaderCircle className="animate-spin text-[var(--green)]" size={18} />
                          Loading PDF…
                        </div>
                      }
                      error={
                        <p role="alert" className="p-8 text-sm text-red-700">
                          This PDF could not be rendered by the browser.
                        </p>
                      }
                    >
                      <div
                        className="relative mx-auto w-fit max-w-full"
                        data-reading-page={page}
                      >
                        <PdfPage
                          pageNumber={page}
                          width={pdfWidth}
                          renderTextLayer
                          renderAnnotationLayer
                        />
                        {annotations
                          .filter((annotation) => annotation.page === page)
                          .flatMap((annotation) =>
                            annotation.rectangles.map((rectangle, index) => (
                              <span
                                key={`${annotation.id}-${index}`}
                                title={annotation.selected_text}
                                className="pointer-events-none absolute bg-[#d7ed9f]/65 mix-blend-multiply"
                                style={{
                                  left: `${rectangle.x * 100}%`,
                                  top: `${rectangle.y * 100}%`,
                                  width: `${rectangle.width * 100}%`,
                                  height: `${rectangle.height * 100}%`,
                                }}
                              />
                            )),
                          )}
                      </div>
                      <p className="mt-4 text-center text-[10px] text-[#89938b]">
                        Select text on the page to save a highlight and note.
                      </p>
                    </PdfDocument>
                  </Suspense>
                </div>
              ) : (
                <div className="flex min-h-[68vh] items-center gap-3 text-sm text-[#69756e]">
                  <LoaderCircle className="animate-spin text-[var(--green)]" size={18} />
                  Loading PDF…
                </div>
              )
            ) : (
              <article className="mx-auto max-w-[720px] px-6 py-9 sm:px-12 sm:py-14">
                <p className="mb-4 text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--green)]">
                  ARTICLE
                </p>
                <h2 className="mb-8 text-3xl font-semibold leading-tight tracking-[-0.045em] sm:text-4xl">
                  {detail.title}
                </h2>
                {detail.url && (
                  <a
                    href={detail.url}
                    target="_blank"
                    rel="noreferrer"
                    className="mb-8 block break-all text-xs text-[var(--green)] underline decoration-[#c8d9c8] underline-offset-4"
                  >
                    Original source
                  </a>
                )}
                <div className="space-y-5 text-[15px] leading-[1.9] text-[#39443d] selection:bg-[#d7ed9f]">
                  {paragraphs.map((paragraph, index) => (
                    <p
                      key={`${paragraph.offset}-${index}`}
                      data-char-start={paragraph.offset}
                    >
                      {renderHighlightedText(
                        paragraph.text,
                        paragraph.offset,
                        annotations,
                      )}
                    </p>
                  ))}
                </div>
              </article>
            )}
          </div>
        </section>

        <aside className="space-y-4">
          <form
            onSubmit={saveGoal}
            className="rounded-[22px] border border-[var(--line)] bg-white p-5"
          >
            <div className="mb-4 flex items-start justify-between">
              <div>
                <p className="mb-1 flex items-center gap-2 text-[10px] font-semibold tracking-[0.12em] text-[var(--green)]">
                  <Target size={13} />
                  YOUR DOCUMENT PLAN
                </p>
                <h2 className="text-base font-semibold tracking-[-0.03em]">
                  Set your pace
                </h2>
              </div>
              <span className="grid size-8 place-items-center rounded-lg bg-[#f1f5ec] text-[var(--green)]">
                <CalendarDays size={15} />
              </span>
            </div>

            <label className="mb-3 block">
              <span className="mb-1.5 block text-[10px] font-semibold text-[#657168]">
                I want to
              </span>
              <select
                value={goalMode}
                onChange={(event) => setGoalMode(event.target.value as GoalMode)}
                className="h-10 w-full rounded-xl border border-[var(--line)] bg-white px-3 text-xs outline-none focus:border-[var(--green)]"
              >
                <option value="minutes_per_day">Read for time each day</option>
                <option value="units_per_day">
                  Read {detail.unit} each day
                </option>
                <option value="finish_by">Finish by a date</option>
              </select>
            </label>

            {(goalMode === "minutes_per_day" || goalMode === "finish_by") && (
              <label className="mb-3 block">
                <span className="mb-1.5 block text-[10px] font-semibold text-[#657168]">
                  Minutes per study day
                </span>
                <input
                  type="number"
                  min="1"
                  max="1440"
                  required
                  value={minutesPerDay}
                  onChange={(event) => setMinutesPerDay(event.target.value)}
                  className="h-10 w-full rounded-xl border border-[var(--line)] px-3 text-xs outline-none focus:border-[var(--green)]"
                />
              </label>
            )}
            {goalMode === "units_per_day" && (
              <label className="mb-3 block">
                <span className="mb-1.5 block text-[10px] font-semibold text-[#657168]">
                  {detail.unit === "pages" ? "Pages" : "Words"} per study day
                </span>
                <input
                  type="number"
                  min="1"
                  required
                  value={unitsPerDay}
                  onChange={(event) => setUnitsPerDay(event.target.value)}
                  className="h-10 w-full rounded-xl border border-[var(--line)] px-3 text-xs outline-none focus:border-[var(--green)]"
                />
              </label>
            )}
            {goalMode === "finish_by" && (
              <label className="mb-3 block">
                <span className="mb-1.5 block text-[10px] font-semibold text-[#657168]">
                  Target completion date
                </span>
                <input
                  type="date"
                  required
                  value={targetDate}
                  onChange={(event) => setTargetDate(event.target.value)}
                  className="h-10 w-full rounded-xl border border-[var(--line)] px-3 text-xs outline-none focus:border-[var(--green)]"
                />
              </label>
            )}

            <div className="mb-4">
              <p className="mb-2 text-[10px] font-semibold text-[#657168]">
                Reading days
              </p>
              <div className="flex gap-1.5">
                {daysOfWeek.map((day) => (
                  <button
                    key={day.value}
                    type="button"
                    aria-label={`Toggle study day ${day.value + 1}`}
                    aria-pressed={studyDays.includes(day.value)}
                    onClick={() =>
                      setStudyDays((current) =>
                        current.includes(day.value)
                          ? current.filter((value) => value !== day.value)
                          : [...current, day.value].sort((a, b) => a - b),
                      )
                    }
                    className={`grid size-7 place-items-center rounded-full text-[10px] font-semibold ${
                      studyDays.includes(day.value)
                        ? "bg-[var(--green)] text-white"
                        : "border border-[var(--line)] text-[#87918a]"
                    }`}
                  >
                    {day.label}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="submit"
              disabled={isSavingGoal || !studyDays.length}
              className="h-10 w-full rounded-xl bg-[var(--green)] text-xs font-semibold text-white transition hover:bg-[var(--green-dark)] disabled:opacity-50"
            >
              {isSavingGoal ? "Saving plan…" : "Save reading plan"}
            </button>

            <div className="mt-4 rounded-2xl bg-[#eff4e9] p-3.5">
              <p className="flex items-center gap-2 text-[10px] font-semibold tracking-[0.08em] text-[#60764e]">
                <Sparkles size={13} />
                FINISH-LINE FORECAST
              </p>
              <p className="mt-2 text-2xl font-semibold tracking-[-0.05em] text-[#243c2f]">
                {forecast?.estimated_completion_date
                  ? formatDate(forecast.estimated_completion_date)
                  : "Building your pace"}
              </p>
              <p className="mt-1 text-[10px] leading-4 text-[#71806e]">
                {forecast?.needs_reading_history
                  ? "Your estimate will appear after your first reading session."
                  : forecast
                    ? `${forecast.remaining_units} ${detail.unit} remaining at your current plan.`
                    : "The estimate adjusts as you read."}
              </p>
              {goalMode === "finish_by" &&
                forecast?.required_minutes_per_study_day !== null &&
                forecast?.required_minutes_per_study_day !== undefined && (
                  <p className="mt-2 text-[10px] leading-4 text-[#60764e]">
                    {forecast.required_minutes_per_study_day} minutes per study
                    day at your recent pace.
                    {forecast.can_meet_target === false
                      ? " Consider increasing your daily time."
                      : ""}
                  </p>
                )}
            </div>
          </form>

          <section className="rounded-[22px] border border-[var(--line)] bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="mb-1 text-[10px] font-semibold tracking-[0.12em] text-[#819087]">
                  THIS READING SESSION
                </p>
                <h2 className="text-base font-semibold tracking-[-0.03em]">
                  Your progress
                </h2>
              </div>
              <Clock3 size={16} className="text-[var(--green)]" />
            </div>
            <div className="mb-3 flex items-end justify-between">
              <span className="text-3xl font-semibold tracking-[-0.05em]">
                {percent}%
              </span>
              <span className="text-[10px] text-[#7c887f]">
                {position.toLocaleString()} of {detail.total_units.toLocaleString()} {detail.unit}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#edf0e9]">
              <div
                className="h-full rounded-full bg-[var(--green)] transition-all"
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="mt-3 text-[10px] text-[#7c887f]">
              {detail.sessions.length} saved reading{" "}
              {detail.sessions.length === 1 ? "session" : "sessions"} ·{" "}
              {annotations.length} highlights
            </p>
          </section>

          <section className="rounded-[22px] border border-[var(--line)] bg-white p-5">
            <div className="mb-3 flex items-center gap-2">
              <Highlighter size={15} className="text-[var(--green)]" />
              <h2 className="text-sm font-semibold">Highlights & notes</h2>
            </div>
            {annotations.length ? (
              <ul className="max-h-[300px] space-y-3 overflow-auto">
                {[...annotations].reverse().map((annotation) => (
                  <li
                    key={annotation.id}
                    className="rounded-xl bg-[#f7f8f4] p-3"
                  >
                    <p className="line-clamp-4 text-[11px] leading-5 text-[#4d5a50]">
                      “{annotation.selected_text}”
                    </p>
                    {annotation.note && (
                      <p className="mt-2 text-[10px] leading-4 text-[#78847a]">
                        {annotation.note}
                      </p>
                    )}
                    <p className="mt-2 text-[9px] text-[#929c93]">
                      {annotation.page
                        ? `Page ${annotation.page}`
                        : "Article highlight"}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[11px] leading-5 text-[#849087]">
                Select a passage while reading and save it as a highlight.
              </p>
            )}
          </section>

          <div className="flex items-start gap-2 rounded-2xl border border-[#e5e9df] bg-[#f8faf5] p-3.5 text-[10px] leading-5 text-[#738072]">
            <Check size={14} className="mt-0.5 shrink-0 text-[var(--green)]" />
            The timer pauses when this tab is hidden or inactive for two minutes.
          </div>
          {error && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-[11px] leading-5 text-red-700">
              {error}
            </p>
          )}
        </aside>
      </div>
    </main>
  );
}
