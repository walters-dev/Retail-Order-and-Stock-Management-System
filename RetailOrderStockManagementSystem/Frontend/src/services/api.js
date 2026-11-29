const BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");

const STATUS_MESSAGES = {
  400: "Check the information you entered.",
  401: "Please sign in again to continue.",
  403: "You do not have permission to perform this action.",
  404: "The requested record was not found.",
  409: "The request conflicts with the current data. Refresh and try again.",
};

export class ApiError extends Error {
  constructor(message, { status = null, fieldErrors = {}, code = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.code = code;
  }
}

export async function requestApi(path, { token, json, headers, ...options } = {}) {
  const requestHeaders = new Headers(headers);
  requestHeaders.set("Accept", "application/json");
  if (token) requestHeaders.set("Authorization", `Bearer ${token}`);
  if (json !== undefined || typeof options.body === "string") {
    requestHeaders.set("Content-Type", "application/json");
  }

  let response;
  let body;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      ...options,
      headers: requestHeaders,
      body: json === undefined ? options.body : JSON.stringify(json),
    });
    if (response.status === 204) return null;
    body = await response.text();
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new ApiError("Unable to reach the server. Check your connection and try again.", {
      status: response?.status,
      code: "NetworkError",
    });
  }

  let data;
  if (body.trim()) {
    try {
      data = JSON.parse(body);
    } catch {
      if (response.ok) {
        throw new ApiError("The server returned an unexpected response.", {
          status: response.status,
          code: "InvalidResponse",
        });
      }
    }
  }

  if (response.ok) return data ?? null;

  if (response.status >= 500) {
    throw new ApiError("An unexpected server error occurred. Please try again.", {
      status: response.status,
    });
  }

  const fieldErrors = Object.fromEntries(
    Object.entries(data?.errors ?? {}).flatMap(([key, value]) => {
      const messages = (Array.isArray(value) ? value : [value])
        .filter((message) => typeof message === "string" && message.trim());
      return messages.length ? [[key, messages]] : [];
    })
  );
  const serverMessage = [
    ...Object.values(fieldErrors).flat(), data?.message, data?.detail, data?.error,
  ].find((message) => typeof message === "string" && message.trim());

  const message = response.status === 401 || response.status === 403
    ? STATUS_MESSAGES[response.status]
    : serverMessage || STATUS_MESSAGES[response.status] || `Request failed (${response.status}).`;
  throw new ApiError(message, {
    status: response.status,
    fieldErrors,
    code: typeof data?.error === "string" ? data.error : null,
  });
}

export function getProducts({ search, category, token, signal } = {}) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (category && category !== "ALL") params.set("category", category);
  const query = params.toString();
  return requestApi(`/api/products${query ? `?${query}` : ""}`, { token, signal });
}

export function login(username, password) {
  return requestApi("/api/Auth/Login", { method: "POST", json: { username, password } });
}

export function createProduct(payload, { token } = {}) {
  return requestApi("/api/products", { method: "POST", token, json: payload });
}

export function updateProduct(id, payload, { token } = {}) {
  return requestApi(`/api/products/${id}`, { method: "PUT", token, json: payload });
}

export function getCustomers({ token, signal } = {}) {
  return requestApi("/api/customers", { token, signal });
}

export function requestOrderQuote(payload, { token } = {}) {
  return requestApi("/api/orders/quote", { method: "POST", token, json: payload });
}

export function createOrder(payload, { token } = {}) {
  return requestApi("/api/orders", { method: "POST", token, json: payload });
}
