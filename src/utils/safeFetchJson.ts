export async function fetchJsonSafe<T = Record<string, unknown>>(
  input: RequestInfo | URL,
  init?: RequestInit,
  fallbackErrorMsg = "সার্ভারের সাথে সংযোগ করতে সমস্যা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।"
): Promise<T> {
  const apiBase = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
  const requestInput =
    typeof input === "string" && input.startsWith("/api/")
      ? `${apiBase}${input}`
      : input;
  const response = await fetch(requestInput, init);
  const rawText = await response.text();
  const trimmed = rawText.trim();

  if (!trimmed) {
    if (!response.ok) {
      throw new Error(fallbackErrorMsg);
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
      throw new Error(
        "সার্ভার সাময়িকভাবে ব্যস্ত বা পুনরায় চালু হচ্ছে। কয়েক সেকেন্ড পর আবার চেষ্টা করুন।"
      );
    }
    throw new Error(fallbackErrorMsg);
  }

  if (!response.ok) {
    const serverMsg =
      data &&
      typeof data === "object" &&
      "error" in data &&
      typeof (data as { error?: unknown }).error === "string"
        ? (data as { error: string }).error
        : fallbackErrorMsg;
    throw new Error(serverMsg);
  }

  return data as T;
}
