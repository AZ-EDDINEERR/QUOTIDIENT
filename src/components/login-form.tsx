"use client";

import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PwaInstallButton } from "@/components/pwa-install-button";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function LoginForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const localDemo = process.env.NODE_ENV === "development" && !process.env.NEXT_PUBLIC_SUPABASE_URL;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const data = new FormData(event.currentTarget);
      if (localDemo) {
        const response = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: data.get("email"), password: data.get("password") }),
        });
        const result = await response.json() as { profile?: { role: string }; error?: string };
        if (!response.ok || !result.profile) throw new Error(result.error ?? "La connexion locale a échoué.");
        router.replace(result.profile.role === "admin" ? "/admin" : "/");
        router.refresh();
        return;
      }
      const supabase = createSupabaseBrowserClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: String(data.get("email")).trim(),
        password: String(data.get("password")),
      });
      if (signInError) {
        setError("Adresse e-mail ou mot de passe incorrect.");
        return;
      }

      const response = await fetch("/api/profile", { cache: "no-store" });
      const result = await response.json() as { profile?: { role: string }; error?: string };
      if (!response.ok || !result.profile) {
        await supabase.auth.signOut();
        setError(result.error ?? "Le profil du compte est introuvable. Contactez l’administrateur.");
        return;
      }
      router.replace(result.profile.role === "admin" ? "/admin" : "/");
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "La connexion a échoué.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="auth-page">
    <section className="auth-card">
      <Link className="auth-brand" href="/"><span className="brand-mark"><Check size={21} /></span><span className="brand-name">quotidien</span></Link>
      <p className="eyebrow">VOTRE ESPACE DE GESTION</p>
      <h1>Bon retour parmi nous</h1>
      <p className="auth-subtitle">Connectez-vous pour retrouver votre espace Quotidien.</p>
      <div className="auth-install"><PwaInstallButton /></div>
      {localDemo ? <div className="auth-alert local-demo-credentials">
        <strong>Mode de test local (données enregistrées sur ce PC)</strong>
        <span>Admin : admin@quotidien.test · AdminDemo2026!</span>
        <span>Client : client@quotidien.test · ClientDemo2026!</span>
      </div> : !configured ? <div className="auth-alert" role="alert">La connexion Supabase n’est pas encore configurée. Ajoutez les variables de <code>.env.example</code> dans <code>.env.local</code>, puis redémarrez le serveur.</div> : null}
      {error ? <div className="auth-error" role="alert">{error}</div> : null}
      <form className="auth-form" onSubmit={submit}>
        <label className="form-field"><span>Adresse e-mail</span><input name="email" type="email" autoComplete="email" placeholder="vous@exemple.ma" required disabled={(!configured && !localDemo) || busy} /></label>
        <label className="form-field"><span>Mot de passe</span><input name="password" type="password" autoComplete="current-password" placeholder="Votre mot de passe" required disabled={(!configured && !localDemo) || busy} /></label>
        <button className="primary-button auth-submit" type="submit" disabled={(!configured && !localDemo) || busy}>{busy ? "Connexion…" : "Se connecter"} <ArrowRight size={16} /></button>
      </form>
      <p className="auth-footnote">
        Votre compte est créé par l’administrateur de votre espace.
        <span className="auth-credit">DEVELOPED BY AZ-EDDINE ERRAHMAOUI</span>
      </p>
    </section>
  </main>;
}
