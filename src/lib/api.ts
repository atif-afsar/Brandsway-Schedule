import { isErrorCode, text, type ErrorCode } from "./text";

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly fields: Record<string, string> = {},
  ) {
    super(text.errors[code]);
  }
}

/** Calls our own API from the browser. Always fails with an ApiError that is safe to show. */
export async function api<T = unknown>(method: "GET" | "POST" | "PATCH", path: string, body: unknown = {}): Promise<T> {
  const file = body instanceof Blob;
  const sent = method === "GET" ? undefined : file ? body : JSON.stringify(body);
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: { "Content-Type": file ? "application/octet-stream" : "application/json" },
      body: sent,
      // Finishes saving even if the page is closed straight after a tap. Browsers allow this for small requests only.
      keepalive: typeof sent === "string" && sent.length < 15_000,
    });
  } catch {
    throw new ApiError("OFFLINE");
  }
  const data = await response.json().catch(() => null);
  if (response.ok) return data as T;
  const code = data?.error?.code;
  if (code === "SIGNED_OUT") window.location.assign("/login");
  throw new ApiError(typeof code === "string" && isErrorCode(code) ? code : "UNKNOWN", data?.error?.fields);
}

export const messageOf = (error: unknown) => (error instanceof ApiError ? error.message : text.errors.UNKNOWN);
