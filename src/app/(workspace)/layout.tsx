import { AuthProvider } from "@/components/auth-provider";
import { getCurrentProfile } from "@/lib/supabase/profile";
import { isSupabaseConfigured } from "@/lib/supabase/server";
import { isLocalDemoEnabled } from "@/lib/local-demo";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<main className="auth-page"><p>Chargement de votre espace…</p></main>}><AuthenticatedWorkspace>{children}</AuthenticatedWorkspace></Suspense>;
}

async function AuthenticatedWorkspace({ children }: { children: ReactNode }) {
  await connection();
  if (!isSupabaseConfigured() && !isLocalDemoEnabled()) redirect("/login?setup=required");

  const session = await getCurrentProfile();
  if (!session) redirect("/login");

  return <AuthProvider profile={session.profile}>{children}</AuthProvider>;
}
