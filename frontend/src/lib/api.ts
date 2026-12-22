export type User = {
  id: number;
  email: string;
};

export type Annotation = {
  id: number;
  selected_text: string;
  note: string;
  page: number | null;
  start_offset: number | null;
  end_offset: number | null;
  rectangles: Array<{ x: number; y: number; width: number; height: number }>;
  created_at: string;
};

export type SavedReadingSession = {
  id: number;
  units_read: number;
  active_minutes: number;
  occurred_on: string;
  start_position: number;
  end_position: number;
  created_at: string;
};

export type GoalMode = "minutes_per_day" | "units_per_day" | "finish_by";

export type ReadingDocument = {
  id: string;
  source_type: "pdf" | "article";
  status: "ready" | "failed";
  title: string;
  url: string;
  total_units: number;
  completed_units: number;
  current_page: number;
  current_position: number;
  unit: "pages" | "words";
  created_at: string;
  updated_at: string;
};

export type ReadingDocumentDetail = ReadingDocument & {
  content: string;
  annotations: Annotation[];
  sessions: SavedReadingSession[];
  goal_mode: GoalMode;
  goal_minutes_per_day: number;
  goal_units_per_day: number;
  goal_target_date: string | null;
  study_days: number[];
};

export type DocumentForecast = {
  unit: "pages" | "words";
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

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function getCookie(name: string) {
  return document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  if (!["GET", "HEAD", "OPTIONS", "TRACE"].includes(method)) {
    if (!getCookie("csrftoken")) {
      const csrfResponse = await fetch(`${apiBase}/api/v1/auth/csrf/`, {
        credentials: "include",
      });
      if (!csrfResponse.ok) {
        throw new Error("Could not initialize secure API access.");
      }
    }
    const csrfToken = getCookie("csrftoken");
    if (!csrfToken) {
      throw new Error("The CSRF cookie is missing. Refresh and try again.");
    }
    headers.set("X-CSRFToken", decodeURIComponent(csrfToken));
  }

  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    method,
    headers,
    credentials: "include",
  });
  if (!response.ok) {
    const responseText = await response.text();
    let message = responseText || `Request failed with status ${response.status}.`;
    try {
      const payload = JSON.parse(responseText) as {
        detail?: string;
        non_field_errors?: string[];
      };
      message =
        payload.detail ??
        payload.non_field_errors?.join(" ") ??
        Object.entries(payload)
          .map(([field, errors]) =>
            `${field}: ${Array.isArray(errors) ? errors.join(" ") : String(errors)}`,
          )
          .join(" ");
    } catch {
      if (!responseText) {
        message = `Request failed with status ${response.status}.`;
      }
    }
    throw new ApiError(message, response.status);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function listDocuments() {
  return apiRequest<ReadingDocument[]>("/api/v1/documents/");
}

export function getDocument(id: string) {
  return apiRequest<ReadingDocumentDetail>(`/api/v1/documents/${id}/`);
}

export function importArticle(url: string) {
  return apiRequest<ReadingDocument>("/api/v1/documents/import-url/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
}

export function uploadPdf(file: File) {
  const body = new FormData();
  body.set("file", file);
  return apiRequest<ReadingDocument>("/api/v1/documents/upload/", {
    method: "POST",
    body,
  });
}

export function documentForecast(id: string) {
  return apiRequest<DocumentForecast>(`/api/v1/documents/${id}/forecast/`);
}

export function apiFileUrl(id: string) {
  return `${apiBase}/api/v1/documents/${id}/file/`;
}

export async function downloadDocument(id: string) {
  const response = await fetch(apiFileUrl(id), { credentials: "include" });
  if (!response.ok) {
    throw new ApiError("The PDF could not be opened.", response.status);
  }
  return URL.createObjectURL(await response.blob());
}
