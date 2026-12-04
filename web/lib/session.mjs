const COOKIE_NAME = "lina_demo";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ONE_DAY_SECONDS = 86400;

export const isUuid = value => typeof value === "string" && UUID_PATTERN.test(value);

/** Session id from the Bearer token (native client) or the cookie (web), or null. */
export function sessionIdFrom(request) {
  const authorization = request.headers.get("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice("Bearer ".length) : null;
  if (isUuid(token)) return token;
  const cookie = request.cookies.get(COOKIE_NAME)?.value;
  return isUuid(cookie) ? cookie : null;
}

export function setSessionCookie(response, request, sessionId) {
  response.cookies.set(COOKIE_NAME, sessionId, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    maxAge: ONE_DAY_SECONDS,
  });
}

export function clearSessionCookie(response) {
  response.cookies.set(COOKIE_NAME, "", { path: "/", maxAge: 0 });
}

export const isNativeClient = request => request.headers.get("x-lina-client") === "android";
