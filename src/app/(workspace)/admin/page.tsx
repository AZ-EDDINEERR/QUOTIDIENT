import { AdminClientManager } from "@/components/admin-client-manager";
import { getCurrentProfile } from "@/lib/supabase/profile";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";

export default function AdminPage() {
  return <Suspense fallback={<p className="empty-state">Chargement de l’administration…</p>}><AdminAccess /></Suspense>;
}

async function AdminAccess() {
  await connection();
  const session = await getCurrentProfile();
  if (!session) redirect("/login");
  if (session.profile.role !== "admin") redirect("/");
  return <AdminClientManager />;
}
