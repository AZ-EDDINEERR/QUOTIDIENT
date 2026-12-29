import { NextRequest, NextResponse } from "next/server";
import { isLocalDemoEnabled, localSessionCookieName } from "@/lib/local-demo";
import { verifySameOrigin } from "@/lib/supabase/api-auth";

export async function POST(request: NextRequest) {
  if (!isLocalDemoEnabled()) return NextResponse.json({ error: "La déconnexion locale est désactivée." }, { status: 404 });
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Origine de requête non autorisée." }, { status: 403 });
  const response = NextResponse.json({ ok: true });
  response.cookies.set(localSessionCookieName, "", { httpOnly: true, maxAge: 0, path: "/", sameSite: "lax" });
  return response;
}
