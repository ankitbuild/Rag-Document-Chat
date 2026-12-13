const API_BASE = import.meta.env.DEV
  ? ""
  : (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

let cachedCsrfToken = "";

export function getCsrfTokenFromCookie() {
  if (typeof document === "undefined") return cachedCsrfToken;
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith("csrf_token="));
  if (match) {
    cachedCsrfToken = decodeURIComponent(match.split("=")[1] || "");
  }
  return cachedCsrfToken;
}

export function setCachedCsrfToken(token) {
  if (token) {
    cachedCsrfToken = token;
  }
}

export class ApiError extends Error {
  constructor(message, status, data = null) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function ensureCsrfToken() {
  const token = getCsrfTokenFromCookie();
  if (token) return token;
  const res = await fetch(`${API_BASE}/api/auth/csrf`, { credentials: "include" });
  if (res.ok) {
    const data = await res.json();
    setCachedCsrfToken(data.csrfToken);
    return data.csrfToken;
  }
  return "";
}

async function apiRequest(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = { ...(options.headers || {}) };

  if (method !== "GET" && method !== "HEAD") {
    const isAuthEntry = path === "/api/auth/login" || path === "/api/auth/register";
    if (!isAuthEntry) {
      const csrf = await ensureCsrfToken();
      if (csrf) {
        headers["X-CSRF-Token"] = csrf;
      }
    }
  }

  if (options.body && !(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    method,
    headers,
    credentials: "include",
  });

  const data = await response.json().catch(() => ({}));
  if (data?.csrfToken) {
    setCachedCsrfToken(data.csrfToken);
  }

  if (!response.ok) {
    throw new ApiError(
      data?.error || `Request failed with status ${response.status}`,
      response.status,
      data
    );
  }

  return data;
}

export function getDocumentFileUrl(documentId, pageNumber) {
  const base = `${API_BASE}/api/documents/${encodeURIComponent(documentId)}/file`;
  return pageNumber ? `${base}#page=${pageNumber}` : base;
}

export const authApi = {
  register: (payload) =>
    apiRequest("/api/auth/register", { method: "POST", body: JSON.stringify(payload) }),
  login: (payload) =>
    apiRequest("/api/auth/login", { method: "POST", body: JSON.stringify(payload) }),
  logout: () => apiRequest("/api/auth/logout", { method: "POST" }),
  me: () => apiRequest("/api/auth/me"),
};

export const documentsApi = {
  list: () => apiRequest("/api/documents"),
  get: (id) => apiRequest(`/api/documents/${encodeURIComponent(id)}`),
  toggleSelect: (id, selected) =>
    apiRequest(`/api/documents/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ selected }),
    }),
  remove: (id) =>
    apiRequest(`/api/documents/${encodeURIComponent(id)}`, { method: "DELETE" }),

  upload(files, onProgress) {
    return new Promise(async (resolve, reject) => {
      try {
        const csrf = await ensureCsrfToken();
        const formData = new FormData();
        for (const file of files) {
          formData.append("files", file);
        }

        const xhr = new XMLHttpRequest();
        xhr.open("POST", `${API_BASE}/api/documents/upload`);
        xhr.withCredentials = true;
        if (csrf) {
          xhr.setRequestHeader("X-CSRF-Token", csrf);
        }

        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable && typeof onProgress === "function") {
            const percent = Math.round((event.loaded / event.total) * 100);
            onProgress(percent);
          }
        };

        xhr.onload = () => {
          let parsed = {};
          try {
            parsed = JSON.parse(xhr.responseText || "{}");
          } catch {
            parsed = {};
          }
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(parsed);
          } else {
            reject(
              new ApiError(
                parsed?.error || `Upload failed with status ${xhr.status}`,
                xhr.status,
                parsed
              )
            );
          }
        };

        xhr.onerror = () => reject(new ApiError("Network error while uploading PDF.", 0));
        xhr.send(formData);
      } catch (err) {
        reject(err);
      }
    });
  },
};

export const conversationsApi = {
  list: () => apiRequest("/api/conversations"),
  create: (payload = {}) =>
    apiRequest("/api/conversations", { method: "POST", body: JSON.stringify(payload) }),
  get: (id) => apiRequest(`/api/conversations/${encodeURIComponent(id)}`),
  rename: (id, title) =>
    apiRequest(`/api/conversations/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }),
  remove: (id) =>
    apiRequest(`/api/conversations/${encodeURIComponent(id)}`, { method: "DELETE" }),
};

export const systemApi = {
  health: () => apiRequest("/api/health"),
};

/**
 * Stream an SSE answer from POST /api/chat/stream with AbortController support.
 */
export async function streamChatResponse({
  conversationId,
  question,
  documentIds,
  signal,
  onMeta,
  onToken,
  onDone,
  onError,
}) {
  const csrf = await ensureCsrfToken();
  const response = await fetch(`${API_BASE}/api/chat/stream`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(csrf ? { "X-CSRF-Token": csrf } : {}),
    },
    body: JSON.stringify({
      ...(conversationId ? { conversationId } : {}),
      question,
      ...(Array.isArray(documentIds) ? { documentIds } : {}),
    }),
    signal,
  });

  if (!response.ok) {
    const errPayload = await response.json().catch(() => ({}));
    throw new ApiError(
      errPayload?.error || `Chat request failed with status ${response.status}`,
      response.status,
      errPayload
    );
  }

  if (!response.body) {
    throw new Error("No stream body returned by the server.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let currentEvent = "message";

  const handleLine = (rawLine) => {
    const line = rawLine.replace(/\r$/, "");
    if (line === "") {
      currentEvent = "message";
      return;
    }
    if (line.startsWith("event:")) {
      currentEvent = line.slice(6).trim();
      return;
    }
    if (line.startsWith("data:")) {
      const text = line.slice(5).trim();
      if (!text) return;
      let payload;
      try {
        payload = JSON.parse(text);
      } catch {
        return;
      }

      if (currentEvent === "meta") {
        onMeta?.(payload);
      } else if (currentEvent === "token") {
        onToken?.(payload.text || "");
      } else if (currentEvent === "done") {
        onDone?.(payload);
      } else if (currentEvent === "error") {
        onError?.(payload.message || "Streaming error occurred.");
      }
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let idx = buffer.indexOf("\n");
    while (idx !== -1) {
      const line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 1);
      handleLine(line);
      idx = buffer.indexOf("\n");
    }
  }

  if (buffer.trim()) {
    for (const trailing of buffer.split("\n")) {
      handleLine(trailing);
    }
  }
}
