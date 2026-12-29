import { NextRequest, NextResponse } from "next/server";
import { requireApiUser, verifySameOrigin } from "@/lib/supabase/api-auth";
import { isLocalDemoEnabled } from "@/lib/local-demo";

type Entity = "operation" | "task" | "schedule" | "appointment" | "invoice";
type RecordBody = Record<string, unknown>;

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const scheduleTypes = ["task", "meeting", "break", "remote", "personal", "leave"] as const;
const invoiceStatuses = ["Payée", "En attente", "En retard"] as const;

function isRecord(value: unknown): value is RecordBody {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function readText(record: RecordBody, key: string, maximum: number) {
  const value = record[key];
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= maximum
    ? value.trim()
    : null;
}

function readDate(record: RecordBody, key: string) {
  const value = record[key];
  if (typeof value !== "string" || !datePattern.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : null;
}

function readTime(record: RecordBody, key: string) {
  const value = record[key];
  return typeof value === "string" && timePattern.test(value) ? value : null;
}

function readAmount(record: RecordBody) {
  const amount = record.amount;
  return typeof amount === "number" && Number.isFinite(amount) && amount > 0 && amount <= 9999999999.99
    ? amount
    : null;
}

function invalidInput() {
  return NextResponse.json({ error: "Vérifiez les informations saisies puis réessayez." }, { status: 400 });
}

function databaseError(message: string) {
  return NextResponse.json({ error: `Les données n’ont pas pu être enregistrées : ${message}` }, { status: 500 });
}

function isEntity(value: unknown): value is Entity {
  return value === "operation" || value === "task" || value === "schedule" || value === "appointment" || value === "invoice";
}

function isScheduleType(value: unknown): value is typeof scheduleTypes[number] {
  return scheduleTypes.some((type) => type === value);
}

function isInvoiceStatus(value: unknown): value is typeof invoiceStatuses[number] {
  return invoiceStatuses.some((status) => status === value);
}

export async function GET() {
  if (isLocalDemoEnabled()) return NextResponse.json({ error: "Le mode local utilise le stockage de démonstration." }, { status: 404 });
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;

  const userId = auth.user.id;
  const [operationsResult, tasksResult, appointmentsResult, invoicesResult, clientsResult, linesResult] = await Promise.all([
    auth.supabase.from("operations").select("id, type, montant, categorie, libelle, date").eq("user_id", userId).order("date", { ascending: false }),
    auth.supabase.from("taches").select("id, titre, date, heure, heure_fin, fait, type").eq("user_id", userId).order("date", { ascending: true }),
    auth.supabase.from("rendez_vous").select("id, objet, date, heure, lieu, contact").eq("user_id", userId).order("date", { ascending: true }),
    auth.supabase.from("factures").select("id, user_id, client_id, numero, date, echeance, statut").eq("user_id", userId).order("date", { ascending: false }),
    auth.supabase.from("clients").select("id, nom").eq("user_id", userId),
    auth.supabase.from("lignes_facture").select("facture_id, quantite, prix").eq("user_id", userId),
  ]);
  const failure = [operationsResult, tasksResult, appointmentsResult, invoicesResult, clientsResult, linesResult].find((result) => result.error);
  if (failure?.error) return databaseError(failure.error.message);

  const tasks = tasksResult.data ?? [];
  const clientsById = new Map((clientsResult.data ?? []).map((client) => [client.id, client.nom]));
  const amountsByInvoice = new Map<string, number>();
  for (const line of linesResult.data ?? []) {
    amountsByInvoice.set(line.facture_id, (amountsByInvoice.get(line.facture_id) ?? 0) + Number(line.quantite) * Number(line.prix));
  }

  return NextResponse.json({
    store: {
      operations: (operationsResult.data ?? []).map((row) => ({
        id: row.id,
        label: row.libelle,
        category: row.categorie,
        date: row.date,
        amount: Number(row.montant),
        kind: row.type,
      })),
      tasks: tasks.filter((row) => row.heure_fin === null).map((row) => ({
        id: row.id,
        title: row.titre,
        date: row.date ?? "",
        time: row.heure?.slice(0, 5) ?? "",
        done: row.fait,
      })),
      schedule: tasks.filter((row) => row.heure_fin !== null).map((row) => ({
        id: row.id,
        title: row.titre,
        date: row.date ?? "",
        start: row.heure?.slice(0, 5) ?? "",
        end: row.heure_fin?.slice(0, 5) ?? "",
        type: row.type,
      })),
      appointments: (appointmentsResult.data ?? []).map((row) => ({
        id: row.id,
        title: row.objet,
        person: row.contact ?? "",
        date: row.date,
        time: row.heure?.slice(0, 5) ?? "",
        place: row.lieu ?? "",
      })),
      invoices: (invoicesResult.data ?? []).map((row) => ({
        id: row.numero,
        databaseId: row.id,
        client: clientsById.get(row.client_id) ?? "Client",
        date: row.date,
        due: row.echeance ?? "",
        amount: amountsByInvoice.get(row.id) ?? 0,
        status: row.statut === "paid" ? "Payée" : row.statut === "overdue" ? "En retard" : "En attente",
      })),
    },
  });
}

export async function POST(request: NextRequest) {
  return saveRecord(request, false);
}

export async function PATCH(request: NextRequest) {
  return saveRecord(request, true);
}

async function saveRecord(request: NextRequest, updating: boolean) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Origine de requête non autorisée." }, { status: 403 });
  if (isLocalDemoEnabled()) return NextResponse.json({ error: "Le mode local utilise le stockage de démonstration." }, { status: 404 });
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return invalidInput();
  }
  if (!isRecord(body) || !isEntity(body.entity) || !isRecord(body.record)) return invalidInput();
  const record = body.record;
  const id = typeof body.id === "string" && uuidPattern.test(body.id) ? body.id : null;
  if (updating && !id) return invalidInput();
  const userId = auth.user.id;

  if (body.entity === "operation") {
    const label = readText(record, "label", 180);
    const category = readText(record, "category", 80);
    const date = readDate(record, "date");
    const amount = readAmount(record);
    const kind = record.kind;
    if (!label || !category || !date || amount === null || (kind !== "income" && kind !== "expense")) return invalidInput();
    const values = { libelle: label, categorie: category, date, montant: amount, type: kind };
    const result = updating
      ? await auth.supabase.from("operations").update(values).eq("id", id).eq("user_id", userId).select("id, type, montant, categorie, libelle, date").maybeSingle()
      : await auth.supabase.from("operations").insert({ ...values, user_id: userId }).select("id, type, montant, categorie, libelle, date").single();
    if (result.error) return databaseError(result.error.message);
    if (!result.data) return NextResponse.json({ error: "Cette opération n’existe plus." }, { status: 404 });
    const row = result.data;
    return NextResponse.json({ record: { id: row.id, label: row.libelle, category: row.categorie, date: row.date, amount: Number(row.montant), kind: row.type } });
  }

  if (body.entity === "task") {
    const title = readText(record, "title", 180);
    const date = readDate(record, "date");
    const time = readTime(record, "time");
    if (!title || !date || !time || typeof record.done !== "boolean") return invalidInput();
    const values = { titre: title, date, heure: time, heure_fin: null, type: "task" as const, fait: record.done };
    const result = updating
      ? await auth.supabase.from("taches").update(values).eq("id", id).eq("user_id", userId).is("heure_fin", null).select("id, titre, date, heure, fait").maybeSingle()
      : await auth.supabase.from("taches").insert({ ...values, user_id: userId }).select("id, titre, date, heure, fait").single();
    if (result.error) return databaseError(result.error.message);
    if (!result.data) return NextResponse.json({ error: "Cette tâche n’existe plus." }, { status: 404 });
    const row = result.data;
    return NextResponse.json({ record: { id: row.id, title: row.titre, date: row.date ?? "", time: row.heure?.slice(0, 5) ?? "", done: row.fait } });
  }

  if (body.entity === "schedule") {
    const title = readText(record, "title", 180);
    const date = readDate(record, "date");
    const start = readTime(record, "start");
    const end = readTime(record, "end");
    const type = record.type;
    if (!title || !date || !start || !end || !isScheduleType(type) || end <= start) return invalidInput();
    const values = { titre: title, date, heure: start, heure_fin: end, type, fait: false };
    const result = updating
      ? await auth.supabase.from("taches").update(values).eq("id", id).eq("user_id", userId).not("heure_fin", "is", null).select("id, titre, date, heure, heure_fin, type").maybeSingle()
      : await auth.supabase.from("taches").insert({ ...values, user_id: userId }).select("id, titre, date, heure, heure_fin, type").single();
    if (result.error) return databaseError(result.error.message);
    if (!result.data) return NextResponse.json({ error: "Ce créneau n’existe plus." }, { status: 404 });
    const row = result.data;
    return NextResponse.json({ record: { id: row.id, title: row.titre, date: row.date ?? "", start: row.heure?.slice(0, 5) ?? "", end: row.heure_fin?.slice(0, 5) ?? "", type: row.type } });
  }

  if (body.entity === "appointment") {
    const title = readText(record, "title", 180);
    const date = readDate(record, "date");
    const time = readTime(record, "time");
    const place = readText(record, "place", 240);
    const person = readText(record, "person", 160);
    if (!title || !date || !time || !place || !person) return invalidInput();
    const values = { objet: title, date, heure: time, lieu: place, contact: person };
    const result = updating
      ? await auth.supabase.from("rendez_vous").update(values).eq("id", id).eq("user_id", userId).select("id, objet, date, heure, lieu, contact").maybeSingle()
      : await auth.supabase.from("rendez_vous").insert({ ...values, user_id: userId }).select("id, objet, date, heure, lieu, contact").single();
    if (result.error) return databaseError(result.error.message);
    if (!result.data) return NextResponse.json({ error: "Ce rendez-vous n’existe plus." }, { status: 404 });
    const row = result.data;
    return NextResponse.json({ record: { id: row.id, title: row.objet, person: row.contact ?? "", date: row.date, time: row.heure?.slice(0, 5) ?? "", place: row.lieu ?? "" } });
  }

  const invoiceNumber = readText(record, "id", 24);
  const databaseId = updating && typeof body.id === "string" ? body.id : null;
  const client = readText(record, "client", 160);
  const date = readDate(record, "date");
  const due = readDate(record, "due");
  const amount = readAmount(record);
  const status = record.status;
  if (!invoiceNumber || !client || !date || !due || amount === null || !isInvoiceStatus(status)) return invalidInput();

  const { data, error } = await auth.supabase.rpc("save_workspace_invoice", {
    p_invoice_id: databaseId,
    p_client_name: client,
    p_invoice_number: invoiceNumber,
    p_invoice_date: date,
    p_due_date: due,
    p_status: status === "Payée" ? "paid" : status === "En retard" ? "overdue" : "sent",
    p_amount: amount,
  });
  if (error) return databaseError(error.message);
  const saved = Array.isArray(data) ? data[0] : data;
  if (!saved || typeof saved !== "object" || !("id" in saved) || typeof saved.id !== "string") {
    return databaseError("La facture a été enregistrée, mais sa confirmation est invalide.");
  }
  return NextResponse.json({ record: { id: invoiceNumber, databaseId: saved.id, client, date, due, amount, status } });
}

export async function DELETE(request: NextRequest) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Origine de requête non autorisée." }, { status: 403 });
  if (isLocalDemoEnabled()) return NextResponse.json({ error: "Le mode local utilise le stockage de démonstration." }, { status: 404 });
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return invalidInput();
  }
  if (!isRecord(body) || !isEntity(body.entity) || typeof body.id !== "string" || !uuidPattern.test(body.id)) return invalidInput();

  let result;
  if (body.entity === "operation") {
    result = await auth.supabase.from("operations").delete().eq("id", body.id).eq("user_id", auth.user.id).select("id").maybeSingle();
  } else if (body.entity === "task") {
    result = await auth.supabase.from("taches").delete().eq("id", body.id).eq("user_id", auth.user.id).is("heure_fin", null).select("id").maybeSingle();
  } else if (body.entity === "schedule") {
    result = await auth.supabase.from("taches").delete().eq("id", body.id).eq("user_id", auth.user.id).not("heure_fin", "is", null).select("id").maybeSingle();
  } else if (body.entity === "appointment") {
    result = await auth.supabase.from("rendez_vous").delete().eq("id", body.id).eq("user_id", auth.user.id).select("id").maybeSingle();
  } else {
    result = await auth.supabase.from("factures").delete().eq("id", body.id).eq("user_id", auth.user.id).select("id").maybeSingle();
  }
  if (result.error) return databaseError(result.error.message);
  if (!result.data) return NextResponse.json({ error: "Cet élément n’existe plus." }, { status: 404 });
  return NextResponse.json({ success: true });
}
