import { normalizeSharedProfilePhoto } from "./normalize.ts";

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const headers = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};
type Session = { actor: string; sessionId: string };
type Source = { sourceKey: string; image: string };
type ProfilePhotoDependencies = {
  getSession(token: string): Promise<Session | null>;
  readSource(calendarId: string, session: Session): Promise<Source | null>;
  storePreview(
    calendarId: string,
    session: Session,
    sourceKey: string,
    image: string | null,
  ): Promise<void>;
};

async function readCalendarId(request: Request): Promise<string | null> {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return null;
  }
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(256);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > bytes.length) {
        void reader.cancel().catch(() => undefined);
        return null;
      }
      bytes.set(value, length);
      length += value.length;
    }
    const body = JSON.parse(new TextDecoder().decode(bytes.subarray(0, length)));
    return body &&
      typeof body === "object" &&
      Object.keys(body).length === 1 &&
      typeof body.calendarId === "string" &&
      UUID.test(body.calendarId)
      ? body.calendarId
      : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export function createProfilePhotoHandler(deps: ProfilePhotoDependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return new Response(null, { status: 405, headers });
    const token = request.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9._-]{1,8192})$/i);
    if (!token) return new Response(null, { status: 401, headers });
    const calendarId = await readCalendarId(request);
    if (!calendarId) return new Response(null, { status: 400, headers });

    try {
      const session = await deps.getSession(token[1]);
      if (!session) return new Response(null, { status: 401, headers });
      const source = await deps.readSource(calendarId, session);
      if (source) {
        const preview = normalizeSharedProfilePhoto(source.image);
        await deps.storePreview(calendarId, session, source.sourceKey, preview);
      }
      return Response.json({ ready: true }, { headers });
    } catch (error) {
      const denied =
        typeof error === "object" && error !== null && "code" in error && error.code === "42501";
      return new Response(null, { status: denied ? 403 : 503, headers });
    }
  };
}
