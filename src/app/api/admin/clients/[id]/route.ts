import { NextRequest, NextResponse } from "next/server";
import { getLocalSession, imageDataUrl, isLocalDemoEnabled, updateLocalClient } from "@/lib/local-demo";
import { requireAdminApi, verifySameOrigin } from "@/lib/supabase/api-auth";

const clientFields = "id, nom, email, telephone, entreprise, ice, photo_url, role, created_at";
const imageTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

export async function PATCH(request: NextRequest, context: RouteContext<"/api/admin/clients/[id]">) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Origine de requête non autorisée." }, { status: 403 });
  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Identifiant client invalide." }, { status: 400 });
  }

  if (isLocalDemoEnabled()) {
    const session = await getLocalSession();
    if (!session || session.profile.role !== "admin") return NextResponse.json({ error: "Accès réservé à l’administration." }, { status: 403 });
    const form = await request.formData();
    const values = {
      nom: form.get("nom"),
      email: form.get("email"),
      telephone: form.get("telephone"),
      entreprise: form.get("entreprise"),
      ice: form.get("ice"),
    };
    if (typeof values.nom !== "string" || typeof values.email !== "string" || typeof values.telephone !== "string"
      || typeof values.entreprise !== "string" || typeof values.ice !== "string") {
      return NextResponse.json({ error: "Données client invalides." }, { status: 400 });
    }
    const normalized = {
      nom: values.nom.trim(),
      email: values.email.trim().toLowerCase(),
      telephone: values.telephone.trim(),
      entreprise: values.entreprise.trim(),
      ice: values.ice.trim(),
    };
    if (!normalized.nom || normalized.nom.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized.email)
      || normalized.email.length > 254 || normalized.telephone.length > 40 || normalized.entreprise.length > 160 || normalized.ice.length > 32) {
      return NextResponse.json({ error: "Vérifiez les champs client et leurs longueurs." }, { status: 400 });
    }
    try {
      const photoUrl = await imageDataUrl(form.get("photo"));
      const client = await updateLocalClient(id, {
        ...normalized,
        ...(photoUrl ? { photo_url: photoUrl } : {}),
      });
      if (!client) return NextResponse.json({ error: "Compte client introuvable." }, { status: 404 });
      return NextResponse.json({ client });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Le compte client n’a pas pu être mis à jour.";
      return NextResponse.json({ error: message }, { status: 400 });
    }
  }

  const auth = await requireAdminApi();
  if ("response" in auth) return auth.response;

  const { data: existing, error: lookupError } = await auth.admin
    .from("utilisateurs")
    .select("id, role, photo_url")
    .eq("id", id)
    .maybeSingle();
  if (lookupError) return NextResponse.json({ error: "Impossible de charger ce compte client." }, { status: 500 });
  if (!existing || existing.role !== "client") return NextResponse.json({ error: "Compte client introuvable." }, { status: 404 });

  const form = await request.formData();
  const nom = form.get("nom");
  const email = form.get("email");
  const telephone = form.get("telephone");
  const entreprise = form.get("entreprise");
  const ice = form.get("ice");
  const photo = form.get("photo");
  if ([nom, email, telephone, entreprise, ice].some((value) => typeof value !== "string")) {
    return NextResponse.json({ error: "Données client invalides." }, { status: 400 });
  }

  const values = {
    nom: (nom as string).trim(),
    email: (email as string).trim().toLowerCase(),
    telephone: (telephone as string).trim(),
    entreprise: (entreprise as string).trim(),
    ice: (ice as string).trim(),
  };
  if (!values.nom || values.nom.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)
    || values.email.length > 254 || values.telephone.length > 40 || values.entreprise.length > 160 || values.ice.length > 32) {
    return NextResponse.json({ error: "Vérifiez les champs client et leurs longueurs." }, { status: 400 });
  }
  if (photo instanceof File && photo.size > 0 && (photo.size > 2 * 1024 * 1024 || !imageTypes.has(photo.type))) {
    return NextResponse.json({ error: "Choisissez une image JPEG, PNG ou WebP de 2 Mo maximum." }, { status: 400 });
  }

  const { data: authUser, error: authLookupError } = await auth.admin.auth.admin.getUserById(id);
  if (authLookupError || !authUser.user) return NextResponse.json({ error: "Compte d’authentification introuvable." }, { status: 404 });

  const { error: authUpdateError } = await auth.admin.auth.admin.updateUserById(id, {
    email: values.email,
    email_confirm: true,
    user_metadata: { ...authUser.user.user_metadata, nom: values.nom, telephone: values.telephone, entreprise: values.entreprise, ice: values.ice },
  });
  if (authUpdateError) return NextResponse.json({ error: authUpdateError.message }, { status: 400 });

  let photoUrl = existing.photo_url;
  if (photo instanceof File && photo.size > 0) {
    const extension = imageTypes.get(photo.type);
    if (!extension) return NextResponse.json({ error: "Format de photo non accepté." }, { status: 400 });
    const path = `${id}/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await auth.admin.storage.from("profile-photos").upload(path, photo, {
      contentType: photo.type,
      cacheControl: "3600",
      upsert: false,
    });
    if (uploadError) return NextResponse.json({ error: `La photo n’a pas pu être enregistrée : ${uploadError.message}` }, { status: 500 });
    photoUrl = auth.admin.storage.from("profile-photos").getPublicUrl(path).data.publicUrl;
  }

  const { data: client, error: updateError } = await auth.admin
    .from("utilisateurs")
    .update({
      nom: values.nom,
      email: values.email,
      telephone: values.telephone || null,
      entreprise: values.entreprise || null,
      ice: values.ice || null,
      photo_url: photoUrl,
    })
    .eq("id", id)
    .eq("role", "client")
    .select(clientFields)
    .single();
  if (updateError) return NextResponse.json({ error: `Le compte a été authentifié mais le profil n’a pas pu être mis à jour : ${updateError.message}` }, { status: 500 });

  return NextResponse.json({ client });
}
