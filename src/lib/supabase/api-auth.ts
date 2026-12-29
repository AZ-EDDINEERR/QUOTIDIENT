import { NextResponse, type NextRequest } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createSupabaseAdminClient, createSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";

type ApiFailure = { response: NextResponse };
type ApiUser = {
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  user: User;
  role: string;
};

export function verifySameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}

export async function requireApiUser(): Promise<ApiFailure | ApiUser> {
  if (!isSupabaseConfigured()) {
    return { response: NextResponse.json({ error: "Supabase n’est pas encore configuré." }, { status: 503 }) };
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return { response: NextResponse.json({ error: "Connexion requise." }, { status: 401 }) };
  }

  const { data: profile, error: profileError } = await supabase
    .from("utilisateurs")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    return { response: NextResponse.json({ error: "Impossible de vérifier le profil." }, { status: 500 }) };
  }
  if (!profile) {
    return { response: NextResponse.json({ error: "Profil introuvable. Vérifiez les migrations Supabase." }, { status: 403 }) };
  }

  return { supabase, user, role: profile.role };
}

export async function requireAdminApi(): Promise<ApiFailure | (ApiUser & { admin: ReturnType<typeof createSupabaseAdminClient> })> {
  const auth = await requireApiUser();
  if ("response" in auth) return { response: auth.response };
  if (auth.role !== "admin") {
    return { response: NextResponse.json({ error: "Accès réservé à l’administration." }, { status: 403 }) };
  }

  try {
    return { supabase: auth.supabase, user: auth.user, role: auth.role, admin: createSupabaseAdminClient() };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Configuration d’administration manquante.";
    return { response: NextResponse.json({ error: message }, { status: 503 }) };
  }
}
