import { auth } from "../firebase";

export class ApiFetchError extends Error {
  status: number;
  data: Record<string, unknown> | null;

  constructor(
    message: string,
    status: number,
    data: Record<string, unknown> | null = null
  ) {
    super(message);
    this.name = "ApiFetchError";
    this.status = status;
    this.data = data;
  }
}

export async function fetchJsonSafe<T = Record<string, unknown>>(
  input: RequestInfo | URL,
  init?: RequestInit,
  fallbackErrorMsg = "সার্ভারের সাথে সংযোগ করতে সমস্যা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।"
): Promise<T> {
  const apiBase = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
  if (
    !apiBase &&
    typeof input === "string" &&
    input.startsWith("/api/") &&
    typeof window !== "undefined" &&
    window.location.hostname.endsWith("github.io")
  ) {
    throw new ApiFetchError(
      "GitHub Pages শুধুমাত্র ফ্রন্টএন্ড হোস্ট করে — ব্যাকএন্ড সার্ভার (VITE_API_BASE_URL) সংযুক্ত নয়। GitHub Actions Variables-এ আপনার ব্যাকএন্ড URL যোগ করুন অথবা AI Studio থেকে Publish করা লিংক ব্যবহার করুন।",
      503,
      null
    );
  }
  const requestInput =
    typeof input === "string" && input.startsWith("/api/")
      ? `${apiBase}${input}`
      : input;

  const headers = new Headers(init?.headers || {});
  if (
    typeof input === "string" &&
    input.startsWith("/api/") &&
    !headers.has("Authorization") &&
    auth.currentUser
  ) {
    try {
      const token = await auth.currentUser.getIdToken();
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
    } catch {
      // ignore token lookup error and let backend return 401 cleanly
    }
  }

  const response = await fetch(requestInput, {
    ...init,
    headers,
  });
  const rawText = await response.text();
  const trimmed = rawText.trim();

  if (!trimmed) {
    if (!response.ok) {
      throw new ApiFetchError(fallbackErrorMsg, response.status, null);
    }
    return {} as T;
  }

  let data: unknown;
  try {
    data = JSON.parse(trimmed);
  } catch {
    const looksLikeHtml =
      trimmed.startsWith("<") ||
      trimmed.toLowerCase().includes("<!doctype") ||
      trimmed.toLowerCase().includes("<html");
    if (looksLikeHtml) {
      throw new ApiFetchError(
        "সার্ভার সাময়িকভাবে ব্যস্ত বা পুনরায় চালু হচ্ছে। কয়েক সেকেন্ড পর আবার চেষ্টা করুন।",
        response.status,
        null
      );
    }
    throw new ApiFetchError(fallbackErrorMsg, response.status, null);
  }

  if (!response.ok) {
    const obj =
      data && typeof data === "object"
        ? (data as Record<string, unknown>)
        : null;
    const serverMsg =
      obj && typeof obj.error === "string" ? obj.error : fallbackErrorMsg;
    throw new ApiFetchError(serverMsg, response.status, obj);
  }

  return data as T;
}
