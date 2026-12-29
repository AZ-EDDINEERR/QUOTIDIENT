import { NextRequest, NextResponse } from "next/server";
import { createLocalClient, getLocalSession, imageDataUrl, isLocalDemoEnabled, listLocalClients } from "@/lib/local-demo";
import { requireAdminApi, verifySameOrigin } from "@/lib/supabase/api-auth";

const clientFields = "id, nom, email, telephone, entreprise, ice, photo_url, role, created_at";
const imageTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

function readText(form: FormData, key: string, maxLength: number) {
  const value = form.get(key);
  return typeof value === "string" && value.trim().length <= maxLength ? value.trim() : null;
}

function invalidImage(file: FormDataEntryValue | null): boolean {
  return file instanceof File && file.size > 0 && (file.size > 2 * 1024 * 1024 || !imageTypes.has(file.type));
}

export async function GET() {
  if (isLocalDemoEnabled()) {
    const session = await getLocalSession();
    if (!session || session.profile.role !== "admin") return NextResponse.json({ error: "Accès réservé à l’administration." }, { status: 403 });
    return NextResponse.json({ clients: await listLocalClients() });
  }
  const auth = await requireAdminApi();
  if ("response" in auth) return auth.response;

  const { data: clients, error } = await auth.admin
    .from("utilisateurs")
    .select(clientFields)
    .eq("role", "client")
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: `Impossible de charger les comptes clients : ${error.message}` }, { status: 500 });
  return NextResponse.json({ clients });
}

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Origine de requête non autorisée." }, { status: 403 });
  if (isLocalDemoEnabled()) {
    const session = await getLocalSession();
    if (!session || session.profile.role !== "admin") return NextResponse.json({ error: "Accès réservé à l’administration." }, { status: 403 });
    const form = await request.formData();
    const nom = readText(form, "nom", 120);
    const email = readText(form, "email", 254)?.toLowerCase();
    const passwordValue = form.get("password");
    const password = typeof passwordValue === "string" ? passwordValue : "";
    const telephone = readText(form, "telephone", 40);
    const entreprise = readText(form, "entreprise", 160);
    const ice = readText(form, "ice", 32);
    if (!nom || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || password.length < 12 || password.length > 128) {
      return NextResponse.json({ error: "Nom, e-mail valide et mot de passe provisoire (12 à 128 caractères) obligatoires." }, { status: 400 });
    }
    if (telephone === null || entreprise === null || ice === null) {
      return NextResponse.json({ error: "Un champ dépasse la longueur autorisée." }, { status: 400 });
    }
    try {
      const photoUrl = await imageDataUrl(form.get("photo"));
      const client = await createLocalClient({ nom, email, password, telephone, entreprise, ice, photo_url: photoUrl });
      return NextResponse.json({ client }, { status: 201 });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Le compte client n’a pas pu être créé.";
      return NextResponse.json({ error: message }, { status: 400 });
    }
  }
  const auth = await requireAdminApi();
  if ("response" in auth) return auth.response;

  const form = await request.formData();
  const nom = readText(form, "nom", 120);
  const email = readText(form, "email", 254)?.toLowerCase();
  const passwordValue = form.get("password");
  const password = typeof passwordValue === "string" ? passwordValue : "";
  const telephone = readText(form, "telephone", 40);
  const entreprise = readText(form, "entreprise", 160);
  const ice = readText(form, "ice", 32);
  const photo = form.get("photo");

  if (!nom || !email || !password || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Nom, e-mail valide et mot de passe provisoire sont obligatoires." }, { status: 400 });
  }
  if (password.length < 12 || password.length > 128) return NextResponse.json({ error: "Le mot de passe provisoire doit contenir entre 12 et 128 caractères." }, { status: 400 });
  if (telephone === null || entreprise === null || ice === null) {
    return NextResponse.json({ error: "Un champ dépasse la longueur autorisée." }, { status: 400 });
  }
  if (invalidImage(photo)) {
    return NextResponse.json({ error: "Choisissez une image JPEG, PNG ou WebP de 2 Mo maximum." }, { status: 400 });
  }

  const { data: created, error: createError } = await auth.admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { nom, telephone, entreprise, ice },
  });
  if (createError || !created.user) {
    return NextResponse.json({ error: createError?.message ?? "Le compte n’a pas pu être créé." }, { status: 400 });
  }

  let photoUrl: string | null = null;
  if (photo instanceof File && photo.size > 0) {
    const extension = imageTypes.get(photo.type);
    if (!extension) {
      const { error: deleteError } = await auth.admin.auth.admin.deleteUser(created.user.id);
      const detail = deleteError ? ` Le compte créé n’a pas pu être supprimé : ${deleteError.message}` : "";
      return NextResponse.json({ error: `Format de photo non accepté.${detail}` }, { status: deleteError ? 500 : 400 });
    }

    const path = `${created.user.id}/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await auth.admin.storage.from("profile-photos").upload(path, photo, {
      contentType: photo.type,
      cacheControl: "3600",
      upsert: false,
    });
    if (uploadError) {
      const { error: deleteError } = await auth.admin.auth.admin.deleteUser(created.user.id);
      const detail = deleteError ? ` Le compte créé n’a pas pu être supprimé : ${deleteError.message}` : "";
      return NextResponse.json({ error: `La photo n’a pas pu être enregistrée : ${uploadError.message}.${detail}` }, { status: 500 });
    }
    photoUrl = auth.admin.storage.from("profile-photos").getPublicUrl(path).data.publicUrl;
  }

  const { data: client, error: profileError } = await auth.admin
    .from("utilisateurs")
    .update({ photo_url: photoUrl })
    .eq("id", created.user.id)
    .select(clientFields)
    .single();

  if (profileError) {
    if (photoUrl) {
      const path = photoUrl.split("/storage/v1/object/public/profile-photos/")[1];
      if (path) {
        const { error: cleanupError } = await auth.admin.storage.from("profile-photos").remove([path]);
        if (cleanupError) {
          return NextResponse.json({ error: `Le profil n’a pas pu être enregistré et la photo temporaire n’a pas pu être supprimée : ${cleanupError.message}` }, { status: 500 });
        }
      }
    }
    const { error: deleteError } = await auth.admin.auth.admin.deleteUser(created.user.id);
    const detail = deleteError ? ` Le compte Auth doit être supprimé manuellement : ${deleteError.message}` : "";
    return NextResponse.json({ error: `Le profil du client n’a pas pu être enregistré.${detail}` }, { status: 500 });
  }

  return NextResponse.json({ client }, { status: 201 });
}
