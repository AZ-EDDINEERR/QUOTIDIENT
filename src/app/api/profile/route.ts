import { NextRequest, NextResponse } from "next/server";
import { getLocalSession, imageDataUrl, isLocalDemoEnabled, updateLocalProfile } from "@/lib/local-demo";
import { createSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { verifySameOrigin } from "@/lib/supabase/api-auth";

const profileFields = "id, nom, email, telephone, entreprise, ice, photo_url, role";

export async function GET() {
  if (isLocalDemoEnabled()) {
    const session = await getLocalSession();
    if (!session) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });
    return NextResponse.json({ profile: session.profile });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase n’est pas encore configuré." }, { status: 503 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  const { data: profile, error } = await supabase
    .from("utilisateurs")
    .select(profileFields)
    .eq("id", user.id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: "Impossible de charger votre profil." }, { status: 500 });
  if (!profile) return NextResponse.json({ error: "Profil introuvable. Vérifiez les migrations Supabase." }, { status: 404 });

  return NextResponse.json({ profile });
}

export async function PATCH(request: NextRequest) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Origine de requête non autorisée." }, { status: 403 });
  if (isLocalDemoEnabled()) {
    const session = await getLocalSession();
    if (!session) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });
    if (request.headers.get("content-type")?.includes("multipart/form-data")) {
      let photoUrl: string | null;
      try {
        photoUrl = await imageDataUrl((await request.formData()).get("photo"));
      } catch (error) {
        const message = error instanceof Error ? error.message : "La photo ne peut pas être téléversée.";
        return NextResponse.json({ error: message }, { status: 400 });
      }
      if (!photoUrl) return NextResponse.json({ error: "Choisissez une photo avant de la téléverser." }, { status: 400 });
      const profile = await updateLocalProfile(session.user.id, { photo_url: photoUrl });
      if (!profile) return NextResponse.json({ error: "Profil introuvable." }, { status: 404 });
      return NextResponse.json({ profile });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Données de profil invalides." }, { status: 400 });
    }
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Données de profil invalides." }, { status: 400 });
    const input = body as Record<string, unknown>;
    const nom = typeof input.nom === "string" ? input.nom.trim() : "";
    const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
    const telephone = typeof input.telephone === "string" ? input.telephone.trim() : "";
    const entreprise = typeof input.entreprise === "string" ? input.entreprise.trim() : "";
    const ice = typeof input.ice === "string" ? input.ice.trim() : "";
    const photoUrl = input.photo_url;
    if (!nom || nom.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254
      || telephone.length > 40 || entreprise.length > 160 || ice.length > 32
      || (photoUrl !== undefined && photoUrl !== null && typeof photoUrl !== "string")) {
      return NextResponse.json({ error: "Vérifiez les champs du profil et leurs longueurs." }, { status: 400 });
    }
    try {
      const changes = {
        nom, email, telephone: telephone || null, entreprise: entreprise || null, ice: ice || null,
        ...(photoUrl === null || typeof photoUrl === "string" ? { photo_url: photoUrl } : {}),
      };
      const profile = await updateLocalProfile(session.user.id, changes);
      if (!profile) return NextResponse.json({ error: "Profil introuvable." }, { status: 404 });
      return NextResponse.json({ profile, emailChangeRequested: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Le profil n’a pas pu être enregistré.";
      return NextResponse.json({ error: message }, { status: 409 });
    }
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase n’est pas encore configuré." }, { status: 503 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  const body: unknown = await request.json();
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Données de profil invalides." }, { status: 400 });
  const input = body as Record<string, unknown>;
  const nom = typeof input.nom === "string" ? input.nom.trim() : "";
  const telephone = typeof input.telephone === "string" ? input.telephone.trim() : "";
  const entreprise = typeof input.entreprise === "string" ? input.entreprise.trim() : "";
  const ice = typeof input.ice === "string" ? input.ice.trim() : "";
  const email = typeof input.email === "string" ? input.email.trim() : user.email ?? "";
  let photoUrl: string | null | undefined;
  if (Object.prototype.hasOwnProperty.call(input, "photo_url")) {
    if (input.photo_url === null) {
      photoUrl = null;
    } else if (typeof input.photo_url === "string") {
      try {
        const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        if (!baseUrl) throw new Error("Missing Supabase URL");
        const base = new URL(baseUrl);
        const candidate = new URL(input.photo_url);
        const allowedPath = `/storage/v1/object/public/profile-photos/${user.id}/`;
        if (candidate.origin !== base.origin || !candidate.pathname.startsWith(allowedPath)) {
          return NextResponse.json({ error: "La photo doit provenir de votre espace de stockage." }, { status: 400 });
        }
        photoUrl = candidate.toString();
      } catch {
        return NextResponse.json({ error: "Adresse de photo invalide." }, { status: 400 });
      }
    } else {
      return NextResponse.json({ error: "Adresse de photo invalide." }, { status: 400 });
    }
  }
  if (!nom || nom.length > 120 || telephone.length > 40 || entreprise.length > 160 || ice.length > 32) {
    return NextResponse.json({ error: "Vérifiez les champs du profil et leurs longueurs." }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Adresse e-mail invalide." }, { status: 400 });
  }

  const authUpdate: { email?: string; data: Record<string, string> } = {
    data: { nom, telephone, entreprise, ice },
  };
  if (email !== user.email) authUpdate.email = email;
  const { error: updateAuthError } = await supabase.auth.updateUser(authUpdate);
  if (updateAuthError) return NextResponse.json({ error: updateAuthError.message }, { status: 400 });

  const updates: {
    nom: string;
    telephone: string | null;
    entreprise: string | null;
    ice: string | null;
    photo_url?: string | null;
  } = { nom, telephone: telephone || null, entreprise: entreprise || null, ice: ice || null };
  if (photoUrl !== undefined) updates.photo_url = photoUrl;

  const { data: profile, error } = await supabase
    .from("utilisateurs")
    .update(updates)
    .eq("id", user.id)
    .select(profileFields)
    .single();
  if (error) return NextResponse.json({ error: "Impossible d’enregistrer le profil. Vérifiez la migration Supabase." }, { status: 500 });

  return NextResponse.json({ profile, emailChangeRequested: email !== user.email });
}
