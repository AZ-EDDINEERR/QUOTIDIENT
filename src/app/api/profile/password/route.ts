import { NextRequest, NextResponse } from "next/server";
import { getLocalSession, isLocalDemoEnabled, updateLocalPassword } from "@/lib/local-demo";
import { verifySameOrigin } from "@/lib/supabase/api-auth";

export async function POST(request: NextRequest) {
  if (!isLocalDemoEnabled()) return NextResponse.json({ error: "La modification locale du mot de passe est désactivée." }, { status: 404 });
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Origine de requête non autorisée." }, { status: 403 });
  const session = await getLocalSession();
  if (!session) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Données de mot de passe invalides." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("password" in body) || typeof body.password !== "string"
    || body.password.length < 12 || body.password.length > 128) {
    return NextResponse.json({ error: "Le mot de passe doit contenir entre 12 et 128 caractères." }, { status: 400 });
  }
  if (!await updateLocalPassword(session.user.id, body.password)) {
    return NextResponse.json({ error: "Le compte est introuvable." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
