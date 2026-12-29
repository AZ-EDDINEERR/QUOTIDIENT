"use client";

import { Building2, Check, LogOut, Mail, Pencil, Plus, Search, ShieldCheck, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useUserProfile } from "@/components/auth-provider";
import { ProfileAvatar } from "@/components/profile-avatar";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { UserProfile } from "@/lib/supabase/profile";

type ManagedClient = UserProfile & { created_at: string };
type ClientResponse = { clients?: ManagedClient[]; error?: string };

export function AdminClientManager() {
  const [clients, setClients] = useState<ManagedClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<ManagedClient | "new" | null>(null);
  const [logoutError, setLogoutError] = useState("");
  const profile = useUserProfile();
  const router = useRouter();

  async function loadClients() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/clients", { cache: "no-store" });
      const result = await response.json() as ClientResponse;
      if (!response.ok) throw new Error(result.error ?? "Impossible de charger les comptes clients.");
      setClients(result.clients ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Impossible de charger les comptes clients.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/admin/clients", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as ClientResponse;
        if (!response.ok) throw new Error(result.error ?? "Impossible de charger les comptes clients.");
        return result.clients ?? [];
      })
      .then((loadedClients) => {
        if (active) setClients(loadedClients);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Impossible de charger les comptes clients.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const visibleClients = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("fr");
    if (!query) return clients;
    return clients.filter((client) =>
      [client.nom, client.email, client.entreprise ?? "", client.telephone ?? "", client.ice ?? ""]
        .some((value) => value.toLocaleLowerCase("fr").includes(query)),
    );
  }, [clients, search]);

  async function saveClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const isNew = editor === "new";
    const clientId = editor && editor !== "new" ? editor.id : null;
    setError("");
    setNotice("");

    try {
      const response = await fetch(clientId ? `/api/admin/clients/${clientId}` : "/api/admin/clients", {
        method: clientId ? "PATCH" : "POST",
        body: formData,
      });
      const result = await response.json() as { client?: ManagedClient; error?: string };
      if (!response.ok || !result.client) throw new Error(result.error ?? "Le compte client n’a pas pu être enregistré.");
      setEditor(null);
      setNotice(isNew
        ? "Le compte client est créé. Remettez son mot de passe provisoire par un canal privé."
        : "Les informations du client ont été mises à jour.");
      await loadClients();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Le compte client n’a pas pu être enregistré.");
    }
  }

  async function signOut() {
    setLogoutError("");
    if (process.env.NODE_ENV === "development" && !process.env.NEXT_PUBLIC_SUPABASE_URL) {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        setLogoutError("La déconnexion n’a pas fonctionné. Réessayez.");
        return;
      }
      router.replace("/login");
      router.refresh();
      return;
    }
    const { error: signOutError } = await createSupabaseBrowserClient().auth.signOut();
    if (signOutError) {
      setLogoutError("La déconnexion n’a pas fonctionné. Réessayez.");
      return;
    }
    router.replace("/login");
    router.refresh();
  }

  return <main className="admin-shell">
    <header className="admin-topbar">
      <Link className="brand" href="/"><span className="brand-mark"><Check size={19} /></span><span className="brand-name">quotidien</span></Link>
      <nav className="admin-top-actions" aria-label="Navigation administrateur">
        <Link href="/">Espace client</Link>
        <Link href="/mon-profil">{profile.nom || "Mon profil"}</Link>
        <button type="button" className="secondary-button" onClick={signOut}><LogOut size={14} /> Déconnexion</button>
      </nav>
    </header>
    <div className="admin-content">
    <div className="page-heading">
      <div><p className="eyebrow">ESPACE ADMINISTRATEUR</p><h1>Clients SaaS</h1><p className="subtitle">Créez des comptes, gérez les coordonnées et mettez à jour les photos de profil.</p></div>
      <button className="primary-button" type="button" aria-label="Ajouter un client" onClick={() => { setError(""); setEditor("new"); }}><Plus size={15} /><span>Ajouter un client</span></button>
    </div>
    <div className="notice">Les comptes sont créés avec le mot de passe provisoire fourni. Communiquez-le au client par un canal sécurisé ; il pourra le changer dans « Mon profil ».</div>
    <div className="stats-grid admin-stats">
      <AdminStat label="Clients SaaS" value={String(clients.length)} icon={<Users size={17} />} />
      <AdminStat label="Profils renseignés" value={String(clients.filter((client) => client.entreprise || client.telephone || client.ice).length)} icon={<Building2 size={17} />} />
      <AdminStat label="Photos de profil" value={String(clients.filter((client) => client.photo_url).length)} icon={<ShieldCheck size={17} />} />
      <AdminStat label="Accès" value="Privé" icon={<Mail size={17} />} />
    </div>
    <section className="panel table-panel">
      <div className="panel-heading admin-table-heading">
        <div><h2>Comptes clients</h2><p>Seuls les administrateurs peuvent ajouter ou modifier ces comptes.</p></div>
        <label className="admin-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher un client" aria-label="Rechercher un client" /></label>
      </div>
      {notice ? <p className="form-success admin-message" role="status">{notice}</p> : null}
      {error ? <p className="form-error admin-message" role="alert">{error}</p> : null}
      {logoutError ? <p className="form-error admin-message" role="alert">{logoutError}</p> : null}
      {loading
        ? <p className="empty-state">Chargement des comptes…</p>
        : <div className="table-scroll"><table className="data-table"><thead><tr><th>Client</th><th>Entreprise</th><th>Téléphone</th><th>ICE</th><th>Créé le</th><th>Action</th></tr></thead><tbody>
          {visibleClients.map((client) => <tr key={client.id}>
            <td><span className="admin-client"><ProfileAvatar url={client.photo_url} name={client.nom || client.email} /><span><strong>{client.nom}</strong><small>{client.email}</small></span></span></td>
            <td>{client.entreprise || "—"}</td><td>{client.telephone || "—"}</td><td>{client.ice || "—"}</td>
            <td>{new Intl.DateTimeFormat("fr-MA", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(client.created_at))}</td>
            <td><button className="icon-button" type="button" aria-label={`Modifier ${client.nom}`} onClick={() => { setError(""); setEditor(client); }}><Pencil size={14} /></button></td>
          </tr>)}
          {visibleClients.length === 0 && <tr><td className="empty-state" colSpan={6}>{search ? "Aucun client ne correspond à cette recherche." : "Aucun compte client pour le moment."}</td></tr>}
        </tbody></table></div>}
    </section>
    {editor ? <ClientModal key={editor === "new" ? "new-client" : editor.id} client={editor === "new" ? null : editor} onClose={() => setEditor(null)} onSubmit={saveClient} /> : null}
    </div>
  </main>;
}

function AdminStat({ label, value, icon }: { label: string; value: string; icon: ReactNode }) {
  return <div className="stat-card"><div className="stat-head"><span>{label}</span><span className="stat-icon">{icon}</span></div><div className="stat-value">{value}</div><div className="stat-foot">Portail de gestion SaaS</div></div>;
}

function ClientModal({ client, onClose, onSubmit }: { client: ManagedClient | null; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="modal admin-modal" role="dialog" aria-modal="true" aria-labelledby="client-modal-title">
      <div className="modal-title"><div><h2 id="client-modal-title">{client ? "Modifier un client" : "Ajouter un client"}</h2><p>{client ? "Mettez à jour le profil du compte." : "Le client pourra se connecter après la création."}</p></div><button type="button" className="close-button" onClick={onClose} aria-label="Fermer"><X size={18} /></button></div>
      <form onSubmit={onSubmit}>
        <div className="form-grid">
          <label className="form-field full"><span>Nom complet</span><input name="nom" required maxLength={120} defaultValue={client?.nom ?? ""} /></label>
          <label className="form-field full"><span>Adresse e-mail</span><input name="email" type="email" required maxLength={254} defaultValue={client?.email ?? ""} /></label>
          {!client ? <label className="form-field full"><span>Mot de passe provisoire (12 caractères minimum)</span><input name="password" type="password" autoComplete="new-password" minLength={12} required /></label> : null}
          <label className="form-field"><span>Téléphone</span><input name="telephone" type="tel" maxLength={40} defaultValue={client?.telephone ?? ""} /></label>
          <label className="form-field"><span>Entreprise</span><input name="entreprise" maxLength={160} defaultValue={client?.entreprise ?? ""} /></label>
          <label className="form-field"><span>ICE</span><input name="ice" maxLength={32} defaultValue={client?.ice ?? ""} /></label>
          <label className="form-field"><span>Photo (JPEG, PNG ou WebP, 2 Mo max.)</span><input name="photo" type="file" accept="image/jpeg,image/png,image/webp" /></label>
        </div>
        <div className="form-actions"><button type="button" className="secondary-button" onClick={onClose}>Annuler</button><button type="submit" className="primary-button"><Check size={14} />{client ? "Enregistrer" : "Créer le compte"}</button></div>
      </form>
    </section>
  </div>;
}
