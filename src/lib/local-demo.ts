import "server-only";

import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cookies } from "next/headers";
import type { UserProfile } from "@/lib/supabase/profile";

const cookieName = "quotidien-local-session";
const dataDirectory = join(process.cwd(), ".local-demo");
const databasePath = join(dataDirectory, "data.json");
const secretPath = join(dataDirectory, "session.key");
const sessionDuration = 7 * 24 * 60 * 60;

type LocalUser = UserProfile & { passwordHash: string; created_at: string };
type LocalDatabase = { users: LocalUser[] };

export type LocalSession = { user: { id: string; email: string }; profile: UserProfile };

export function isLocalDemoEnabled() {
  return process.env.NODE_ENV === "development" && !process.env.NEXT_PUBLIC_SUPABASE_URL;
}

function isLocalUser(value: unknown): value is LocalUser {
  if (!value || typeof value !== "object") return false;
  const user = value as Record<string, unknown>;
  return typeof user.id === "string"
    && typeof user.nom === "string"
    && typeof user.email === "string"
    && (user.telephone === null || typeof user.telephone === "string")
    && (user.entreprise === null || typeof user.entreprise === "string")
    && (user.ice === null || typeof user.ice === "string")
    && (user.photo_url === null || typeof user.photo_url === "string")
    && (user.role === "admin" || user.role === "client")
    && typeof user.passwordHash === "string"
    && typeof user.created_at === "string";
}

function isLocalDatabase(value: unknown): value is LocalDatabase {
  return Boolean(value && typeof value === "object"
    && "users" in value && Array.isArray(value.users)
    && value.users.every(isLocalUser));
}

function hashPassword(password: string, salt = randomBytes(16).toString("hex")) {
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

function verifyPassword(password: string, savedHash: string) {
  const [salt, hash] = savedHash.split(":");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = scryptSync(password, salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function publicProfile(user: LocalUser): UserProfile {
  return {
    id: user.id,
    nom: user.nom,
    email: user.email,
    telephone: user.telephone,
    entreprise: user.entreprise,
    ice: user.ice,
    photo_url: user.photo_url,
    role: user.role,
  };
}

async function writeDatabase(database: LocalDatabase) {
  const temporaryPath = `${databasePath}.${randomUUID()}.tmp`;
  await writeFile(temporaryPath, JSON.stringify(database, null, 2), { encoding: "utf8", mode: 0o600 });
  await rename(temporaryPath, databasePath);
}

let databaseInitialization: Promise<void> | null = null;
async function ensureDatabase() {
  if (!databaseInitialization) {
    databaseInitialization = (async () => {
      await mkdir(dataDirectory, { recursive: true });
      try {
        const saved: unknown = JSON.parse(await readFile(databasePath, "utf8"));
        if (!isLocalDatabase(saved)) throw new Error("Le fichier de données de test local est invalide.");
      } catch (error) {
        if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
        const now = new Date().toISOString();
        await writeDatabase({
          users: [
            {
              id: "00000000-0000-4000-8000-000000000001",
              nom: "Administrateur démo",
              email: "admin@quotidien.test",
              telephone: null,
              entreprise: "Quotidien",
              ice: null,
              photo_url: null,
              role: "admin",
              passwordHash: hashPassword("AdminDemo2026!"),
              created_at: now,
            },
            {
              id: "00000000-0000-4000-8000-000000000002",
              nom: "Client démo",
              email: "client@quotidien.test",
              telephone: null,
              entreprise: "Entreprise démo",
              ice: null,
              photo_url: null,
              role: "client",
              passwordHash: hashPassword("ClientDemo2026!"),
              created_at: now,
            },
          ],
        });
      }
    })();
  }
  await databaseInitialization;
}

async function readDatabase() {
  await ensureDatabase();
  const saved: unknown = JSON.parse(await readFile(databasePath, "utf8"));
  if (!isLocalDatabase(saved)) throw new Error("Le fichier de données de test local est invalide.");
  return saved;
}

let updateQueue: Promise<void> = Promise.resolve();
async function updateDatabase<T>(update: (database: LocalDatabase) => T | Promise<T>): Promise<T> {
  const previous = updateQueue;
  let release = () => {};
  updateQueue = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try {
    const database = await readDatabase();
    const result = await update(database);
    await writeDatabase(database);
    return result;
  } finally {
    release();
  }
}

async function readSecret() {
  await ensureDatabase();
  try {
    return await readFile(secretPath);
  } catch (error) {
    if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
    const secret = randomBytes(32);
    try {
      await writeFile(secretPath, secret, { flag: "wx", mode: 0o600 });
      return secret;
    } catch (writeError) {
      if (!(writeError && typeof writeError === "object" && "code" in writeError && writeError.code === "EEXIST")) throw writeError;
      return readFile(secretPath);
    }
  }
}

function signature(payload: string, secret: Buffer) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export async function createLocalSessionToken(userId: string) {
  const payload = Buffer.from(JSON.stringify({ userId, expiresAt: Date.now() + sessionDuration * 1000 })).toString("base64url");
  return `${payload}.${signature(payload, await readSecret())}`;
}

export async function authenticateLocalDemo(email: string, password: string) {
  const database = await readDatabase();
  const user = database.users.find((candidate) => candidate.email.toLowerCase() === email.trim().toLowerCase());
  if (!user || !verifyPassword(password, user.passwordHash)) return null;
  return publicProfile(user);
}

export async function getLocalSession(): Promise<LocalSession | null> {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token) return null;
  const [payload, receivedSignature] = token.split(".");
  if (!payload || !receivedSignature) return null;
  const secret = await readSecret();
  const expectedSignature = Buffer.from(signature(payload, secret));
  const actualSignature = Buffer.from(receivedSignature);
  if (expectedSignature.length !== actualSignature.length || !timingSafeEqual(expectedSignature, actualSignature)) return null;

  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!decoded || typeof decoded !== "object" || !("userId" in decoded) || !("expiresAt" in decoded)
    || typeof decoded.userId !== "string" || typeof decoded.expiresAt !== "number" || decoded.expiresAt <= Date.now()) return null;
  const database = await readDatabase();
  const user = database.users.find((candidate) => candidate.id === decoded.userId);
  if (!user) return null;
  return { user: { id: user.id, email: user.email }, profile: publicProfile(user) };
}

export async function getLocalProfile(userId: string) {
  const database = await readDatabase();
  const user = database.users.find((candidate) => candidate.id === userId);
  return user ? publicProfile(user) : null;
}

export async function updateLocalProfile(userId: string, changes: Partial<Pick<UserProfile, "nom" | "email" | "telephone" | "entreprise" | "ice" | "photo_url">>) {
  return updateDatabase((database) => {
    const user = database.users.find((candidate) => candidate.id === userId);
    if (!user) return null;
    if (changes.email && database.users.some((candidate) => candidate.id !== userId && candidate.email.toLowerCase() === changes.email?.toLowerCase())) {
      throw new Error("Cette adresse e-mail est déjà utilisée.");
    }
    Object.assign(user, changes);
    return publicProfile(user);
  });
}

export async function updateLocalPassword(userId: string, password: string) {
  return updateDatabase((database) => {
    const user = database.users.find((candidate) => candidate.id === userId);
    if (!user) return false;
    user.passwordHash = hashPassword(password);
    return true;
  });
}

export async function listLocalClients() {
  const database = await readDatabase();
  return database.users.filter((user) => user.role === "client").map((user) => ({ ...publicProfile(user), created_at: user.created_at }));
}

export async function createLocalClient(input: {
  nom: string;
  email: string;
  telephone: string;
  entreprise: string;
  ice: string;
  password: string;
  photo_url: string | null;
}) {
  return updateDatabase((database) => {
    if (database.users.some((user) => user.email.toLowerCase() === input.email.toLowerCase())) {
      throw new Error("Un compte utilise déjà cette adresse e-mail.");
    }
    const user: LocalUser = {
      id: randomUUID(),
      nom: input.nom,
      email: input.email,
      telephone: input.telephone || null,
      entreprise: input.entreprise || null,
      ice: input.ice || null,
      photo_url: input.photo_url,
      role: "client",
      passwordHash: hashPassword(input.password),
      created_at: new Date().toISOString(),
    };
    database.users.push(user);
    return { ...publicProfile(user), created_at: user.created_at };
  });
}

export async function updateLocalClient(id: string, input: {
  nom: string;
  email: string;
  telephone: string;
  entreprise: string;
  ice: string;
  photo_url?: string;
}) {
  return updateDatabase((database) => {
    const user = database.users.find((candidate) => candidate.id === id && candidate.role === "client");
    if (!user) return null;
    if (database.users.some((candidate) => candidate.id !== id && candidate.email.toLowerCase() === input.email.toLowerCase())) {
      throw new Error("Un compte utilise déjà cette adresse e-mail.");
    }
    const { photo_url, ...values } = input;
    Object.assign(user, values);
    if (photo_url !== undefined) user.photo_url = photo_url;
    return { ...publicProfile(user), created_at: user.created_at };
  });
}

export async function imageDataUrl(file: FormDataEntryValue | null) {
  if (!(file instanceof File) || file.size === 0) return null;
  if (file.size > 2 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Choisissez une image JPEG, PNG ou WebP de 2 Mo maximum.");
  }
  return `data:${file.type};base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}`;
}

export const localSessionCookieName = cookieName;
export const localSessionMaxAge = sessionDuration;
