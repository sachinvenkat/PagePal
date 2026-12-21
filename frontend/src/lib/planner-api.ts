export type GoalMode = "minutes_per_day" | "units_per_day" | "finish_by";
export type ReadingUnit = "pages" | "words";

export type ReadingSessionInput = {
  units_read: number;
  active_minutes: number;
  occurred_on: string;
};

export type ForecastRequest = {
  unit: ReadingUnit;
  total_units: number;
  completed_units: number;
  today: string;
  sessions: ReadingSessionInput[];
  goal_mode: GoalMode;
  study_days: number[];
  minutes_per_day?: number;
  units_per_day?: number;
  target_date?: string;
};

export type ForecastResult = {
  unit: ReadingUnit;
  remaining_units: number;
  units_per_active_minute: number | null;
  estimated_units_per_study_day: number | null;
  required_minutes_per_study_day: number | null;
  available_study_days: number | null;
  estimated_completion_date: string | null;
  can_meet_target: boolean | null;
  needs_reading_history: boolean;
};

const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

export async function getForecast(
  input: ForecastRequest,
): Promise<ForecastResult> {
  const response = await fetch(`${apiBase}/api/v1/planner/forecast/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  if (!response.ok) {
    const body = (await response.json()) as { detail?: string };
    const message =
      typeof body.detail === "string"
        ? body.detail
        : JSON.stringify(body);
    throw new Error(message || "Could not calculate the reading forecast.");
  }

  return (await response.json()) as ForecastResult;
}
