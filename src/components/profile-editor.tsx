"use client";

import { Camera, Check, KeyRound, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ProfileAvatar } from "@/components/profile-avatar";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { UserProfile } from "@/lib/supabase/profile";

export function ProfileEditor({ profile }: { profile: UserProfile }) {
  const [photoUrl, setPhotoUrl] = useState(profile.photo_url);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();

  useEffect(() => {
    if (!photoPreview) return;
    return () => URL.revokeObjectURL(photoPreview);
  }, [photoPreview]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const form = new FormData(event.currentTarget);
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nom: form.get("nom"),
          telephone: form.get("telephone"),
          entreprise: form.get("entreprise"),
          ice: form.get("ice"),
          email: form.get("email"),
          photo_url: photoUrl,
        }),
      });
      const result = await response.json() as { error?: string; profile?: UserProfile; emailChangeRequested?: boolean };
      if (!response.ok) throw new Error(result.error ?? "Le profil n’a pas pu être enregistré.");

      if (result.profile) setPhotoUrl(result.profile.photo_url);
      setMessage(result.emailChangeRequested
        ? "Profil enregistré. Confirmez le changement d’adresse depuis le lien envoyé par e-mail."
        : "Votre profil a été enregistré.");
      setPhoto(null);
      setPhotoPreview(null);
      router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Le profil n’a pas pu être enregistré.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadPhoto(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!photo) {
      setError("Choisissez une photo avant de la téléverser.");
      return;
    }
    if (photo.size > 2 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(photo.type)) {
      setError("Choisissez une image JPEG, PNG ou WebP de 2 Mo maximum.");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");
    let uploadedPath: string | null = null;
    try {
      const extension = photo.type === "image/jpeg" ? "jpg" : photo.type === "image/png" ? "png" : "webp";
      const localDemo = process.env.NODE_ENV === "development" && !process.env.NEXT_PUBLIC_SUPABASE_URL;
      let response: Response;
      if (localDemo) {
        const formData = new FormData();
        formData.set("photo", photo);
        response = await fetch("/api/profile", { method: "PATCH", body: formData });
      } else {
        const path = `${profile.id}/${crypto.randomUUID()}.${extension}`;
        const supabase = createSupabaseBrowserClient();
        const { error: uploadError } = await supabase.storage.from("profile-photos").upload(path, photo, {
          contentType: photo.type,
          cacheControl: "3600",
          upsert: false,
        });
        if (uploadError) throw uploadError;
        uploadedPath = path;

        const url = supabase.storage.from("profile-photos").getPublicUrl(path).data.publicUrl;
        response = await fetch("/api/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nom: profile.nom,
            telephone: profile.telephone ?? "",
            entreprise: profile.entreprise ?? "",
            ice: profile.ice ?? "",
            photo_url: url,
          }),
        });
      }
      const result = await response.json() as { error?: string; profile?: UserProfile };
      if (!response.ok) throw new Error(result.error ?? "La photo n’a pas pu être enregistrée.");

      setPhotoUrl(result.profile?.photo_url ?? profile.photo_url);
      setPhoto(null);
      setPhotoPreview(null);
      setMessage("Votre photo de profil a été mise à jour.");
      router.refresh();
    } catch (uploadError) {
      const { error: cleanupError } = uploadedPath
        ? await createSupabaseBrowserClient().storage.from("profile-photos").remove([uploadedPath])
        : { error: null };
      const message = uploadError instanceof Error ? uploadError.message : "La photo n’a pas pu être téléversée.";
      setError(cleanupError ? `${message} Le fichier temporaire n’a pas pu être supprimé : ${cleanupError.message}` : message);
    } finally {
      setSaving(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const password = String(form.get("password"));
    if (password.length < 12) {
      setError("Utilisez au moins 12 caractères pour le nouveau mot de passe.");
      setSaving(false);
      return;
    }
    if (password !== form.get("confirmPassword")) {
      setError("Les deux mots de passe ne correspondent pas.");
      setSaving(false);
      return;
    }

    try {
      if (process.env.NODE_ENV === "development" && !process.env.NEXT_PUBLIC_SUPABASE_URL) {
        const response = await fetch("/api/profile/password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password }),
        });
        const result = await response.json() as { error?: string };
        if (!response.ok) throw new Error(result.error ?? "Le mot de passe n’a pas pu être modifié.");
      } else {
        const { error: passwordError } = await createSupabaseBrowserClient().auth.updateUser({ password });
        if (passwordError) throw passwordError;
      }
      formElement.reset();
      setMessage("Votre mot de passe a été modifié.");
    } catch (passwordError) {
      setError(passwordError instanceof Error ? passwordError.message : "Le mot de passe n’a pas pu être modifié.");
    } finally {
      setSaving(false);
    }
  }

  return <div className="settings-stack">
    <section className="panel settings-panel profile-photo-panel">
      <div className="settings-heading"><div><h2>Photo de profil</h2><p>JPG, PNG ou WebP · 2 Mo maximum</p></div><Camera size={19} color="#668174" /></div>
      <form className="photo-form" onSubmit={uploadPhoto}>
        <ProfileAvatar url={photoPreview ?? photoUrl} name={profile.nom || profile.email} className="profile-avatar-large" />
        <div className="photo-actions">
          <label className="secondary-button photo-picker">Choisir une photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
            const file = event.target.files?.[0] ?? null;
            setPhoto(file);
            setPhotoPreview(file ? URL.createObjectURL(file) : null);
          }} /></label>
          {photo ? <span className="photo-filename">{photo.name}</span> : null}
          <button type="submit" className="primary-button" disabled={!photo || saving}><Camera size={14} /> Téléverser</button>
        </div>
      </form>
    </section>

    <section className="panel settings-panel">
      <div className="settings-heading"><div><h2>Mes informations</h2><p>Mettez à jour les informations de votre compte.</p></div></div>
      <form className="profile-form" onSubmit={saveProfile}>
        <div className="form-grid">
          <Field label="Nom complet" name="nom" defaultValue={profile.nom} required />
          <Field label="Adresse e-mail" name="email" type="email" defaultValue={profile.email} required />
          <Field label="Téléphone" name="telephone" type="tel" defaultValue={profile.telephone ?? ""} />
          <Field label="Entreprise" name="entreprise" defaultValue={profile.entreprise ?? ""} />
          <Field label="ICE" name="ice" defaultValue={profile.ice ?? ""} full />
        </div>
        <div className="form-actions"><button type="submit" className="primary-button" disabled={saving}><Save size={14} /> Enregistrer le profil</button></div>
      </form>
    </section>

    <section className="panel settings-panel">
      <div className="settings-heading"><div><h2>Mot de passe</h2><p>Choisissez un mot de passe de 12 caractères minimum.</p></div><KeyRound size={19} color="#668174" /></div>
      <form className="profile-form" onSubmit={changePassword}>
        <div className="form-grid">
          <Field label="Nouveau mot de passe" name="password" type="password" required minLength={12} autoComplete="new-password" />
          <Field label="Confirmer le mot de passe" name="confirmPassword" type="password" required minLength={12} autoComplete="new-password" />
        </div>
        <div className="form-actions"><button type="submit" className="primary-button" disabled={saving}><Check size={14} /> Modifier le mot de passe</button></div>
      </form>
    </section>
    {message ? <p className="form-success" role="status">{message}</p> : null}
    {error ? <p className="form-error" role="alert">{error}</p> : null}
  </div>;
}

function Field({ label, name, defaultValue, type = "text", required = false, minLength, autoComplete, full }: {
  label: string;
  name: string;
  defaultValue?: string;
  type?: string;
  required?: boolean;
  minLength?: number;
  autoComplete?: string;
  full?: boolean;
}) {
  return <label className={`form-field${full ? " full" : ""}`}><span>{label}</span><input name={name} type={type} defaultValue={defaultValue} required={required} minLength={minLength} autoComplete={autoComplete} /></label>;
}
