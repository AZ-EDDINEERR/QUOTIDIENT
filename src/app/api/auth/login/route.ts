import { NextRequest, NextResponse } from "next/server";
import { authenticateLocalDemo, createLocalSessionToken, isLocalDemoEnabled, localSessionCookieName, localSessionMaxAge } from "@/lib/local-demo";
import { verifySameOrigin } from "@/lib/supabase/api-auth";

export async function POST(request: NextRequest) {
  if (!isLocalDemoEnabled()) return NextResponse.json({ error: "La connexion locale est désactivée." }, { status: 404 });
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Origine de requête non autorisée." }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Données de connexion invalides." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("email" in body) || !("password" in body)
    || typeof body.email !== "string" || typeof body.password !== "string") {
    return NextResponse.json({ error: "Adresse e-mail ou mot de passe invalide." }, { status: 400 });
  }

  const profile = await authenticateLocalDemo(body.email, body.password);
  if (!profile) return NextResponse.json({ error: "Adresse e-mail ou mot de passe incorrect." }, { status: 401 });
  const token = await createLocalSessionToken(profile.id);
  const response = NextResponse.json({ profile });
  response.cookies.set(localSessionCookieName, token, {
    httpOnly: true,
    maxAge: localSessionMaxAge,
    path: "/",
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
  });
  return response;
}
