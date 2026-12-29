"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { UserProfile } from "@/lib/supabase/profile";

const AuthContext = createContext<UserProfile | null>(null);

export function AuthProvider({ profile, children }: { profile: UserProfile; children: ReactNode }) {
  return <AuthContext.Provider value={profile}>{children}</AuthContext.Provider>;
}

export function useUserProfile() {
  const profile = useContext(AuthContext);
  if (!profile) throw new Error("Le profil utilisateur est requis dans l’espace authentifié.");
  return profile;
}
