import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigins = new Set([
  "https://trivinteriors.com",
  "https://www.trivinteriors.com",
  "http://127.0.0.1:5500",
  "http://localhost:5500"
]);

function getCorsHeaders(origin: string | null): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin && allowedOrigins.has(origin)
      ? origin
      : "https://trivinteriors.com",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin"
  };
}

function respond(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

Deno.serve(async (request: Request) => {
  const corsHeaders = getCorsHeaders(request.headers.get("origin"));
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return respond({ error: "Method not allowed." }, 405, corsHeaders);
  }

  const authorization = request.headers.get("Authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!authorization || !token) {
    return respond({ error: "Sign in before inviting a customer." }, 401, corsHeaders);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publicKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !publicKey || !serviceRoleKey) {
    console.error("Required Supabase function environment variables are missing.");
    return respond({ error: "The invitation service is not configured." }, 500, corsHeaders);
  }

  const userClient = createClient(supabaseUrl, publicKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: authorization } }
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(token);
  if (userError || !userData.user) {
    return respond({ error: "Your session is invalid or expired. Sign in again." }, 401, corsHeaders);
  }

  const { data: profile, error: profileError } = await userClient
    .from("profiles")
    .select("role")
    .eq("id", userData.user.id)
    .maybeSingle();
  if (profileError) {
    console.error("Could not verify invitation permissions:", profileError.message);
    return respond({ error: "Could not verify staff permissions." }, 500, corsHeaders);
  }
  if (!profile || profile.role !== "staff") {
    return respond({ error: "Only staff can invite customers." }, 403, corsHeaders);
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return respond({ error: "Request body must be valid JSON." }, 400, corsHeaders);
  }
  if (!isRecord(payload) || typeof payload.email !== "string") {
    return respond({ error: "A customer email address is required." }, 400, corsHeaders);
  }

  const email = payload.email.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return respond({ error: "Enter a valid customer email address." }, 400, corsHeaders);
  }

  if (payload.fullName !== undefined && typeof payload.fullName !== "string") {
    return respond({ error: "Customer name must be text." }, 400, corsHeaders);
  }
  const fullName = typeof payload.fullName === "string" ? payload.fullName.trim() : "";
  if (fullName.length > 120) {
    return respond({ error: "Customer name must be 120 characters or fewer." }, 400, corsHeaders);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const { error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(email, {
    redirectTo: "https://trivinteriors.com/portal.html",
    data: fullName ? { full_name: fullName } : {}
  });
  if (inviteError) {
    console.error("Customer invitation failed:", inviteError.message);
    return respond({ error: inviteError.message }, 400, corsHeaders);
  }

  return respond({ success: true, email }, 200, corsHeaders);
});
