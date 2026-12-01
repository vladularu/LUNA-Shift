import { createClient } from "@supabase/supabase-js";
import { createProfilePhotoHandler } from "./handler.ts";

const url = Deno.env.get("SUPABASE_URL");
const publicKey = Deno.env.get("SUPABASE_ANON_KEY");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

if (!url || !publicKey || !serviceKey) {
  Deno.serve(() => new Response(null, { status: 503 }));
} else {
  const verifier = createClient(url, publicKey, { auth });
  const worker = createClient(url, serviceKey, { auth });
  Deno.serve(
    createProfilePhotoHandler({
      async getSession(token) {
        const { data, error } = await verifier.auth.getClaims(token);
        const claims = data?.claims;
        if (error || claims?.role !== "authenticated" || typeof claims.session_id !== "string") {
          return null;
        }
        return { actor: claims.sub, sessionId: claims.session_id };
      },
      async readSource(calendarId, session) {
        const { data, error } = await worker.rpc("sharing_normalize_profile_photo", {
          p_calendar_id: calendarId,
          p_actor: session.actor,
          p_session_id: session.sessionId,
        });
        if (error) throw error;
        return data;
      },
      async storePreview(calendarId, session, sourceKey, image) {
        const { error } = await worker.rpc("sharing_normalize_profile_photo", {
          p_calendar_id: calendarId,
          p_actor: session.actor,
          p_session_id: session.sessionId,
          p_source_key: sourceKey,
          p_preview: image,
        });
        if (error) throw error;
      },
    }),
  );
}
