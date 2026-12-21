"use client";

import {
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  Clock3,
  FileText,
  Flame,
  Link2,
  Plus,
  Sparkles,
  Target,
  Upload,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { FormEvent, useMemo, useState } from "react";

import {
  ForecastResult,
  GoalMode,
  ReadingSessionInput,
  ReadingUnit,
  getForecast,
} from "@/lib/planner-api";

const weekdays = [
  { value: 0, label: "M" },
  { value: 1, label: "T" },
  { value: 2, label: "W" },
  { value: 3, label: "T" },
  { value: 4, label: "F" },
  { value: 5, label: "S" },
  { value: 6, label: "S" },
];

function localDateString(date: Date) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function shortDate(value: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
  }).format(new Date(`${value}T12:00:00`));
}

type SessionDraft = {
  units: string;
  minutes: string;
  date: string;
};

export default function Home() {
  const [unit, setUnit] = useState<ReadingUnit>("pages");
  const [totalUnits, setTotalUnits] = useState("120");
  const [completedUnits, setCompletedUnits] = useState("38");
  const [goalMode, setGoalMode] = useState<GoalMode>("minutes_per_day");
  const [minutesPerDay, setMinutesPerDay] = useState("30");
  const [unitsPerDay, setUnitsPerDay] = useState("8");
  const [targetDate, setTargetDate] = useState("");
  const [studyDays, setStudyDays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [sessions, setSessions] = useState<ReadingSessionInput[]>([]);
  const [draft, setDraft] = useState<SessionDraft>({
    units: "",
    minutes: "",
    date: "",
  });
  const [forecast, setForecast] = useState<ForecastResult | null>(null);
  const [error, setError] = useState("");
  const [isCalculating, setIsCalculating] = useState(false);

  const progressPercent = useMemo(() => {
    const total = Number(totalUnits);
    const completed = Number(completedUnits);
    if (!total || total <= 0) return 0;
    return Math.max(0, Math.min(100, (completed / total) * 100));
  }, [completedUnits, totalUnits]);

  const chartData = useMemo(
    () =>
      [...sessions]
        .sort((left, right) => left.occurred_on.localeCompare(right.occurred_on))
        .slice(-7)
        .map((session) => ({
          day: shortDate(session.occurred_on),
          pages: session.units_read,
          minutes: session.active_minutes,
        })),
    [sessions],
  );

  function toggleStudyDay(day: number) {
    setStudyDays((current) =>
      current.includes(day)
        ? current.filter((value) => value !== day)
        : [...current, day].sort((a, b) => a - b),
    );
  }

  function addSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const unitsRead = Number(draft.units);
    const activeMinutes = Number(draft.minutes);
    if (!draft.date || unitsRead <= 0 || activeMinutes <= 0) return;

    setSessions((current) => [
      ...current,
      {
        units_read: unitsRead,
        active_minutes: activeMinutes,
        occurred_on: draft.date,
      },
    ]);
    setDraft((current) => ({ ...current, units: "", minutes: "" }));
    setForecast(null);
    setError("");
  }

  async function calculateForecast(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsCalculating(true);
    setForecast(null);
    setError("");

    try {
      const request = {
        unit,
        total_units: Number(totalUnits),
        completed_units: Number(completedUnits),
        today: localDateString(new Date()),
        sessions,
        goal_mode: goalMode,
        study_days: studyDays,
        ...(goalMode === "minutes_per_day" || goalMode === "finish_by"
          ? { minutes_per_day: Number(minutesPerDay) }
          : {}),
        ...(goalMode === "units_per_day"
          ? { units_per_day: Number(unitsPerDay) }
          : {}),
        ...(goalMode === "finish_by" ? { target_date: targetDate } : {}),
      };

      setForecast(await getForecast(request));
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The forecast could not be calculated.",
      );
    } finally {
      setIsCalculating(false);
    }
  }

  return (
    <div className="min-h-screen md:flex">
      <aside className="hidden w-[248px] shrink-0 border-r border-[var(--line)] bg-[var(--cream)] px-5 py-7 md:flex md:flex-col">
        <a href="#" className="flex items-center gap-3 px-2">
          <span className="grid size-10 place-items-center rounded-2xl bg-[var(--green)] text-white">
            <BookOpen size={20} strokeWidth={2.2} />
          </span>
          <span className="text-[19px] font-semibold tracking-[-0.04em]">
            pageflow
          </span>
        </a>

        <p className="mb-3 mt-12 px-3 text-[10px] font-bold uppercase tracking-[0.17em] text-[var(--muted)]">
          Workspace
        </p>
        <nav className="space-y-1">
          <a
            href="#planner"
            className="flex items-center gap-3 rounded-xl bg-[#e8f1e8] px-3 py-3 text-sm font-semibold text-[var(--green-dark)]"
          >
            <Target size={17} />
            Reading planner
          </a>
          <a
            href="#sessions"
            className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-[#69756e] transition hover:bg-[#f0f2ed]"
          >
            <Clock3 size={17} />
            Reading sessions
          </a>
        </nav>

        <div className="mt-auto rounded-2xl bg-[#eaf0dd] p-4">
          <div className="mb-3 flex size-9 items-center justify-center rounded-xl bg-white text-[var(--green)]">
            <Flame size={18} />
          </div>
          <p className="text-sm font-semibold">Small steps add up.</p>
          <p className="mt-1 text-xs leading-5 text-[#69756e]">
            Your plan adapts as your reading rhythm changes.
          </p>
        </div>
        <div className="mt-5 flex items-center gap-3 px-2">
          <div className="grid size-9 place-items-center rounded-full bg-[#dbe9d2] text-xs font-bold text-[var(--green-dark)]">
            Y
          </div>
          <div>
            <p className="text-xs font-semibold">Your space</p>
            <p className="text-[11px] text-[var(--muted)]">Personal library</p>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-4 pb-12 pt-5 sm:px-7 lg:px-11 lg:pt-8">
        <header className="mx-auto flex max-w-[1180px] items-center justify-between">
          <div className="flex items-center gap-3 md:hidden">
            <span className="grid size-9 place-items-center rounded-xl bg-[var(--green)] text-white">
              <BookOpen size={18} />
            </span>
            <span className="font-semibold tracking-[-0.04em]">pageflow</span>
          </div>
          <div className="hidden text-xs text-[var(--muted)] md:block">
            READING DASHBOARD
          </div>
          <button
            type="button"
            className="ml-auto flex items-center gap-2 rounded-full border border-[var(--line)] bg-white px-3 py-2 text-xs font-medium text-[#526058]"
          >
            <span className="size-2 rounded-full bg-[#83ae66]" />
            Reading coach
            <Sparkles size={14} className="text-[var(--green)]" />
          </button>
        </header>

        <div className="mx-auto mt-8 max-w-[1180px]">
          <section className="mb-7 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div>
              <p className="mb-2 text-sm font-medium text-[var(--green)]">
                YOUR READING RHYTHM
              </p>
              <h1 className="max-w-2xl text-[34px] font-semibold leading-[1.08] tracking-[-0.055em] sm:text-[42px]">
                Make room for a
                <br className="hidden sm:block" /> little more learning.
              </h1>
              <p className="mt-3 max-w-lg text-sm leading-6 text-[#748078]">
                Set a goal for what you&apos;re reading. Pageflow learns your pace
                and helps you find a finish line that fits.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-[#718078]">
              <span className="flex size-8 items-center justify-center rounded-full bg-white">
                <Check size={15} className="text-[var(--green)]" />
              </span>
              Pace adapts after every session
            </div>
          </section>

          <section className="grid gap-4 lg:grid-cols-[1.35fr_0.85fr]">
            <form
              id="planner"
              onSubmit={calculateForecast}
              className="rounded-[26px] border border-[var(--line)] bg-white p-5 shadow-[0_8px_28px_rgba(27,50,37,0.035)] sm:p-7"
            >
              <div className="mb-6 flex items-start justify-between gap-4">
                <div>
                  <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-[var(--green)]">
                    <Target size={15} />
                    PLAN A DOCUMENT
                  </div>
                  <h2 className="text-xl font-semibold tracking-[-0.04em]">
                    Build your reading plan
                  </h2>
                  <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
                    Choose how you want to pace this read.
                  </p>
                </div>
                <span className="hidden rounded-full bg-[#f3f5ef] px-3 py-1.5 text-[11px] text-[#77827a] sm:inline-flex">
                  PDF or article
                </span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-2 block text-xs font-semibold text-[#56625a]">
                    Content type
                  </span>
                  <select
                    value={unit}
                    onChange={(event) => setUnit(event.target.value as ReadingUnit)}
                    className="h-11 w-full rounded-xl border border-[var(--line)] bg-white px-3 text-sm outline-none transition focus:border-[var(--green)]"
                  >
                    <option value="pages">PDF · pages</option>
                    <option value="words">Article · words</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-2 block text-xs font-semibold text-[#56625a]">
                    Total {unit}
                  </span>
                  <input
                    type="number"
                    min="1"
                    required
                    value={totalUnits}
                    onChange={(event) => setTotalUnits(event.target.value)}
                    className="h-11 w-full rounded-xl border border-[var(--line)] px-3 text-sm outline-none transition focus:border-[var(--green)]"
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-xs font-semibold text-[#56625a]">
                    Already completed
                  </span>
                  <input
                    type="number"
                    min="0"
                    required
                    value={completedUnits}
                    onChange={(event) => setCompletedUnits(event.target.value)}
                    className="h-11 w-full rounded-xl border border-[var(--line)] px-3 text-sm outline-none transition focus:border-[var(--green)]"
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-xs font-semibold text-[#56625a]">
                    I want to
                  </span>
                  <select
                    value={goalMode}
                    onChange={(event) => setGoalMode(event.target.value as GoalMode)}
                    className="h-11 w-full rounded-xl border border-[var(--line)] bg-white px-3 text-sm outline-none transition focus:border-[var(--green)]"
                  >
                    <option value="minutes_per_day">Read for time each day</option>
                    <option value="units_per_day">Read a number each day</option>
                    <option value="finish_by">Finish by a date</option>
                  </select>
                </label>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {(goalMode === "minutes_per_day" || goalMode === "finish_by") && (
                  <label className="block">
                    <span className="mb-2 block text-xs font-semibold text-[#56625a]">
                      Reading minutes per study day
                    </span>
                    <input
                      type="number"
                      min="1"
                      required
                      value={minutesPerDay}
                      onChange={(event) => setMinutesPerDay(event.target.value)}
                      className="h-11 w-full rounded-xl border border-[var(--line)] px-3 text-sm outline-none transition focus:border-[var(--green)]"
                    />
                  </label>
                )}
                {goalMode === "units_per_day" && (
                  <label className="block">
                    <span className="mb-2 block text-xs font-semibold text-[#56625a]">
                      {unit === "pages" ? "Pages" : "Words"} per study day
                    </span>
                    <input
                      type="number"
                      min="1"
                      required
                      value={unitsPerDay}
                      onChange={(event) => setUnitsPerDay(event.target.value)}
                      className="h-11 w-full rounded-xl border border-[var(--line)] px-3 text-sm outline-none transition focus:border-[var(--green)]"
                    />
                  </label>
                )}
                {goalMode === "finish_by" && (
                  <label className="block">
                    <span className="mb-2 block text-xs font-semibold text-[#56625a]">
                      Target finish date
                    </span>
                    <input
                      type="date"
                      required
                      min={localDateString(new Date())}
                      value={targetDate}
                      onChange={(event) => setTargetDate(event.target.value)}
                      className="h-11 w-full rounded-xl border border-[var(--line)] px-3 text-sm outline-none transition focus:border-[var(--green)]"
                    />
                  </label>
                )}
              </div>

              <div className="mt-5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#56625a]">
                    Days you plan to read
                  </span>
                  <span className="text-[11px] text-[var(--muted)]">
                    Used for the finish estimate
                  </span>
                </div>
                <div className="flex gap-2">
                  {weekdays.map((day) => (
                    <button
                      key={`${day.label}-${day.value}`}
                      type="button"
                      aria-label={`Toggle weekday ${day.value + 1}`}
                      aria-pressed={studyDays.includes(day.value)}
                      onClick={() => toggleStudyDay(day.value)}
                      className={`grid size-9 place-items-center rounded-full text-xs font-semibold transition ${
                        studyDays.includes(day.value)
                          ? "bg-[var(--green)] text-white"
                          : "border border-[var(--line)] bg-white text-[#859087] hover:border-[#9eb8a6]"
                      }`}
                    >
                      {day.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-6 flex flex-col gap-3 border-t border-[var(--line)] pt-5 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[11px] leading-5 text-[var(--muted)]">
                  {unit === "words"
                    ? "Articles are tracked by word progress, not estimated pages."
                    : "Your PDF page progress and active reading time work together."}
                </p>
                <button
                  type="submit"
                  disabled={isCalculating || !studyDays.length}
                  className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--green)] px-5 text-sm font-semibold text-white transition hover:bg-[var(--green-dark)] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {isCalculating ? "Calculating…" : "Update forecast"}
                  <ArrowUpRight size={16} />
                </button>
              </div>
              {error && (
                <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </p>
              )}
            </form>

            <div className="flex flex-col gap-4">
              <section className="rounded-[26px] bg-[#193d31] p-6 text-white shadow-[0_12px_30px_rgba(25,61,49,0.12)] sm:p-7">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-xs font-medium text-[#c2d6c6]">
                    <CalendarDays size={15} />
                    COMPLETION FORECAST
                  </span>
                  <span className="rounded-full bg-white/10 px-2.5 py-1 text-[10px] text-[#d3e2d5]">
                    Estimate
                  </span>
                </div>
                <p className="mt-8 text-[12px] text-[#c2d6c6]">Your projected finish</p>
                <p className="mt-1 text-[38px] font-semibold tracking-[-0.055em]">
                  {forecast?.estimated_completion_date
                    ? shortDate(forecast.estimated_completion_date)
                    : "—"}
                </p>
                <p className="mt-2 text-xs leading-5 text-[#c2d6c6]">
                  {forecast?.needs_reading_history
                    ? "Add a reading session to estimate your finish date."
                    : forecast
                      ? `${forecast.remaining_units.toLocaleString()} ${unit} left at your current plan.`
                      : "Set your goal and add reading sessions to see your estimate."}
                </p>
                {goalMode === "finish_by" &&
                  forecast?.required_minutes_per_study_day !== null &&
                  forecast?.required_minutes_per_study_day !== undefined && (
                    <p className="mt-2 text-xs leading-5 text-[#d3e2d5]">
                      At your recent pace, you need about{" "}
                      {forecast.required_minutes_per_study_day} minutes per study
                      day to meet that date.{" "}
                      {forecast.can_meet_target
                        ? "That fits your daily time goal."
                        : "That is more time than your current daily goal."}
                    </p>
                  )}
                <div className="mt-7 border-t border-white/15 pt-5">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="text-[#c2d6c6]">Document progress</span>
                    <span className="font-semibold text-white">
                      {Math.round(progressPercent)}%
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full rounded-full bg-[var(--lime)] transition-all"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>
                {forecast?.units_per_active_minute !== null &&
                  forecast?.units_per_active_minute !== undefined && (
                    <div className="mt-5 flex items-center justify-between rounded-xl bg-white/8 px-3 py-2.5 text-xs">
                      <span className="text-[#c2d6c6]">Recent pace</span>
                      <span className="font-semibold">
                        {forecast.units_per_active_minute} {unit}/min
                      </span>
                    </div>
                  )}
              </section>

              <section className="rounded-[26px] border border-[var(--line)] bg-white p-5 sm:p-6">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold">Your recent pace</p>
                    <p className="mt-1 text-[11px] text-[var(--muted)]">
                      Sessions you add below
                    </p>
                  </div>
                  <span className="grid size-9 place-items-center rounded-xl bg-[#f1f5ec] text-[var(--green)]">
                    <Clock3 size={17} />
                  </span>
                </div>
                {chartData.length ? (
                  <div className="h-[132px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} barSize={18}>
                        <CartesianGrid vertical={false} stroke="#eef0eb" />
                        <XAxis
                          dataKey="day"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 10, fill: "#87918a" }}
                          dy={8}
                        />
                        <YAxis hide />
                        <Tooltip
                          cursor={{ fill: "#f6f7f3" }}
                          contentStyle={{
                            border: "1px solid #e7e9e3",
                            borderRadius: 12,
                            fontSize: 12,
                          }}
                        />
                        <Bar
                          dataKey="pages"
                          name={unit === "pages" ? "Pages / words" : "Words"}
                          fill="#1f7a5a"
                          radius={[5, 5, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="grid h-[132px] place-items-center rounded-2xl bg-[#f7f8f5] text-center">
                    <p className="max-w-[200px] text-xs leading-5 text-[var(--muted)]">
                      Add a couple of sessions to see how your pace is changing.
                    </p>
                  </div>
                )}
                <div className="mt-3 flex items-center gap-2 text-[11px] text-[var(--muted)]">
                  <span className="size-2 rounded-full bg-[var(--green)]" />
                  Content progress per session
                </div>
              </section>
            </div>
          </section>

          <section id="sessions" className="mt-5 grid gap-4 lg:grid-cols-[1fr_1.15fr]">
            <form
              onSubmit={addSession}
              className="rounded-[26px] border border-[var(--line)] bg-white p-5 sm:p-6"
            >
              <div className="mb-5 flex items-start justify-between">
                <div>
                  <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-[var(--green)]">
                    <Clock3 size={15} />
                    READING HISTORY
                  </div>
                  <h2 className="text-lg font-semibold tracking-[-0.04em]">
                    Add a session
                  </h2>
                </div>
                <span className="grid size-9 place-items-center rounded-xl bg-[#f1f5ec] text-[var(--green)]">
                  <Plus size={18} />
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label>
                  <span className="mb-1.5 block text-[11px] font-semibold text-[#56625a]">
                    {unit === "pages" ? "Pages read" : "Words read"}
                  </span>
                  <input
                    type="number"
                    min="0.1"
                    step="any"
                    required
                    value={draft.units}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, units: event.target.value }))
                    }
                    className="h-10 w-full rounded-xl border border-[var(--line)] px-3 text-sm outline-none focus:border-[var(--green)]"
                    placeholder={unit === "pages" ? "e.g. 8" : "e.g. 1200"}
                  />
                </label>
                <label>
                  <span className="mb-1.5 block text-[11px] font-semibold text-[#56625a]">
                    Active minutes
                  </span>
                  <input
                    type="number"
                    min="0.1"
                    step="any"
                    required
                    value={draft.minutes}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, minutes: event.target.value }))
                    }
                    className="h-10 w-full rounded-xl border border-[var(--line)] px-3 text-sm outline-none focus:border-[var(--green)]"
                    placeholder="e.g. 25"
                  />
                </label>
                <label>
                  <span className="mb-1.5 block text-[11px] font-semibold text-[#56625a]">
                    Date
                  </span>
                  <input
                    type="date"
                    required
                    value={draft.date}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, date: event.target.value }))
                    }
                    className="h-10 w-full rounded-xl border border-[var(--line)] px-2 text-xs outline-none focus:border-[var(--green)]"
                  />
                </label>
              </div>
              <button
                type="submit"
                className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#dce7dc] bg-[#f8faf6] text-xs font-semibold text-[var(--green-dark)] transition hover:bg-[#edf4eb]"
              >
                <Plus size={15} />
                Add to reading history
              </button>
            </form>

            <section className="rounded-[26px] border border-[var(--line)] bg-white p-5 sm:p-6">
              <div className="mb-4 flex items-start justify-between">
                <div>
                  <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-[var(--green)]">
                    <BookOpen size={15} />
                    YOUR NEXT READ
                  </div>
                  <h2 className="text-lg font-semibold tracking-[-0.04em]">
                    Add your first document
                  </h2>
                </div>
                <span className="rounded-full bg-[#f3f5ef] px-2.5 py-1 text-[10px] text-[#77827a]">
                  PDF · Article URL
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  className="flex min-h-[92px] items-center gap-3 rounded-2xl border border-dashed border-[#d6dfd5] bg-[#fafbf8] p-4 text-left transition hover:border-[#91b29d] hover:bg-[#f5f8f2]"
                  onClick={() =>
                    setError("PDF import is the next build step; your planner is ready to connect.")
                  }
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-[var(--green)] shadow-sm">
                    <Upload size={18} />
                  </span>
                  <span>
                    <span className="block text-xs font-semibold">Upload a PDF</span>
                    <span className="mt-1 block text-[10px] text-[var(--muted)]">
                      Read and track page progress
                    </span>
                  </span>
                  <FileText size={16} className="ml-auto text-[#a2aba4]" />
                </button>
                <button
                  type="button"
                  className="flex min-h-[92px] items-center gap-3 rounded-2xl border border-dashed border-[#d6dfd5] bg-[#fafbf8] p-4 text-left transition hover:border-[#91b29d] hover:bg-[#f5f8f2]"
                  onClick={() =>
                    setError("Article URL import is the next build step; your planner is ready to connect.")
                  }
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-[var(--green)] shadow-sm">
                    <Link2 size={18} />
                  </span>
                  <span>
                    <span className="block text-xs font-semibold">Add an article URL</span>
                    <span className="mt-1 block text-[10px] text-[var(--muted)]">
                      Keep web reading in one place
                    </span>
                  </span>
                  <ArrowDownRight size={16} className="ml-auto text-[#a2aba4]" />
                </button>
              </div>
              <p className="mt-3 text-[10px] leading-4 text-[var(--muted)]">
                This first slice implements the planner engine. Document import and reader
                persistence are the next connected features.
              </p>
            </section>
          </section>

          <section className="mt-5 rounded-2xl border border-[#e9ebe5] bg-[#f9faf7] px-5 py-4">
            <div className="flex flex-col gap-2 text-xs text-[#69756e] sm:flex-row sm:items-center sm:justify-between">
              <span className="flex items-center gap-2 font-medium">
                <Sparkles size={14} className="text-[var(--green)]" />
                Your pace is personal. Forecasts improve as you add sessions.
              </span>
              <span className="flex items-center gap-1">
                <ArrowUpRight size={13} />
                Planner preview
              </span>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
