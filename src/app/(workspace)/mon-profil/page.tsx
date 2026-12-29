import { ProfileEditor } from "@/components/profile-editor";
import { getCurrentProfile } from "@/lib/supabase/profile";
import { ArrowLeft, Shield } from "lucide-react";
import { connection } from "next/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

export default function MonProfilPage() {
  return <Suspense fallback={<p className="empty-state">Chargement du profil…</p>}><ProfileAccess /></Suspense>;
}

async function ProfileAccess() {
  await connection();
  const session = await getCurrentProfile();
  if (!session) redirect("/login");
  return <main className="profile-page">
    <div className="profile-page-inner">
      <nav className="profile-page-nav" aria-label="Navigation du profil">
        <Link href="/" className="profile-back-link"><ArrowLeft size={15} /> Retour à l’espace</Link>
        {session.profile.role === "admin" ? <Link href="/admin" className="profile-admin-link"><Shield size={14} /> Administration SaaS</Link> : null}
      </nav>
      <header className="profile-page-heading">
        <p className="eyebrow">MON COMPTE</p>
        <h1>Mon profil</h1>
        <p className="subtitle">Gérez vos informations, votre photo et la sécurité de votre compte.</p>
      </header>
      <ProfileEditor profile={session.profile} />
    </div>
  </main>;
}
