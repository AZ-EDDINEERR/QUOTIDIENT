import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getLocalSession, isLocalDemoEnabled } from "@/lib/local-demo";

export type UserProfile = {
  id: string;
  nom: string;
  email: string;
  telephone: string | null;
  entreprise: string | null;
  ice: string | null;
  photo_url: string | null;
  role: "admin" | "client";
};

export async function getCurrentProfile() {
  if (isLocalDemoEnabled()) return getLocalSession();
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return null;

  const { data: profile, error: profileError } = await supabase
    .from("utilisateurs")
    .select("id, nom, email, telephone, entreprise, ice, photo_url, role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) throw new Error(`Impossible de charger le profil : ${profileError.message}`);
  if (!profile) return null;

  return { user, profile: profile as UserProfile };
}
