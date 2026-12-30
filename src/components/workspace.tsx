"use client";

import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileText,
  LayoutDashboard,
  ListTodo,
  Plus,
  Pencil,
  Shield,
  UserRound,
  Wallet,
  LogOut,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useUserProfile } from "@/components/auth-provider";
import { ProfileAvatar } from "@/components/profile-avatar";
import { PwaInstallButton } from "@/components/pwa-install-button";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Section = "dashboard" | "argent" | "factures" | "planning" | "temps" | "rendez-vous";
type Operation = { id: string; label: string; category: string; date: string; amount: number; kind: "income" | "expense" };
type Task = { id: string; title: string; date: string; time: string; done: boolean };
type ScheduleBlock = { id: string; title: string; date: string; start: string; end: string; type: "task" | "meeting" | "break" | "remote" | "personal" | "leave" };
type Appointment = { id: string; title: string; person: string; date: string; time: string; place: string };
type Invoice = { id: string; databaseId?: string; client: string; date: string; due: string; amount: number; status: "Payée" | "En attente" | "En retard" };
type EditableRecord = Operation | Task | Appointment | Invoice;
type CashflowMonth = { date: Date; label: string; income: number; expense: number };
type Store = { operations: Operation[]; tasks: Task[]; schedule: ScheduleBlock[]; appointments: Appointment[]; invoices: Invoice[] };
type ScheduleDraft = { block?: ScheduleBlock; date: string; start: string };

const STORAGE_KEY = "quotidien-demo-v1";
const isLocalDemo = process.env.NODE_ENV === "development" && !process.env.NEXT_PUBLIC_SUPABASE_URL;
const links: { id: Section; label: string; href: string; icon: typeof LayoutDashboard }[] = [
  { id: "dashboard", label: "Vue d’ensemble", href: "/", icon: LayoutDashboard },
  { id: "argent", label: "Argent", href: "/argent", icon: Wallet },
  { id: "factures", label: "Factures", href: "/factures", icon: FileText },
  { id: "planning", label: "Planning", href: "/planning", icon: CheckSquare },
  { id: "temps", label: "Gestion du temps", href: "/temps", icon: Clock3 },
  { id: "rendez-vous", label: "Rendez-vous", href: "/rendez-vous", icon: CalendarDays },
];

const seed: Store = {
  operations: [
    { id: "o1", label: "Prestation — Atelier Atlas", category: "Revenu", date: "28 déc. 2026", amount: 4200, kind: "income" },
    { id: "o2", label: "Loyer du bureau", category: "Logement", date: "27 déc. 2026", amount: 1800, kind: "expense" },
    { id: "o3", label: "Fournitures de bureau", category: "Achats", date: "26 déc. 2026", amount: 375, kind: "expense" },
    { id: "o4", label: "Facture #2026-018", category: "Revenu", date: "24 déc. 2026", amount: 2500, kind: "income" },
    { id: "o5", label: "Internet & téléphone", category: "Services", date: "22 déc. 2026", amount: 299, kind: "expense" },
  ],
  tasks: [
    { id: "t1", title: "Envoyer le devis à Yasmine", date: "29 déc. 2026", time: "09:30", done: false },
    { id: "t2", title: "Préparer les documents comptables", date: "29 déc. 2026", time: "11:00", done: false },
    { id: "t3", title: "Relancer la facture #2026-016", date: "30 déc. 2026", time: "14:00", done: true },
    { id: "t4", title: "Mettre à jour le budget mensuel", date: "31 déc. 2026", time: "10:00", done: false },
  ],
  schedule: [],
  appointments: [
    { id: "a1", title: "Point projet — Identité visuelle", person: "Yasmine El Amrani", date: "29 déc. 2026", time: "10:30", place: "Google Meet" },
    { id: "a2", title: "Rendez-vous bancaire", person: "Banque Populaire", date: "29 déc. 2026", time: "15:00", place: "Casablanca, centre" },
    { id: "a3", title: "Déjeuner avec l’équipe", person: "Équipe", date: "30 déc. 2026", time: "12:30", place: "La Sqala" },
  ],
  invoices: [
    { id: "2026-018", client: "Atelier Atlas", date: "28 déc. 2026", due: "11 janv. 2027", amount: 4200, status: "Payée" },
    { id: "2026-017", client: "Yasmine El Amrani", date: "22 déc. 2026", due: "05 janv. 2027", amount: 3500, status: "En attente" },
    { id: "2026-016", client: "Maison Safi", date: "15 déc. 2026", due: "25 déc. 2026", amount: 2150, status: "En retard" },
    { id: "2026-015", client: "Atelier Atlas", date: "08 déc. 2026", due: "22 déc. 2026", amount: 1800, status: "Payée" },
  ],
};

const emptyStore: Store = { operations: [], tasks: [], schedule: [], appointments: [], invoices: [] };

const titleBySection: Record<Section, { title: string; subtitle: string; eyebrow: string }> = {
  dashboard: { title: "Bonjour, Nadia 👋", subtitle: "Voici ce qui se passe dans votre espace aujourd’hui.", eyebrow: "MARDI 29 DÉCEMBRE 2026" },
  argent: { title: "Votre argent", subtitle: "Gardez une vue claire sur vos entrées et vos sorties.", eyebrow: "GESTION FINANCIÈRE" },
  factures: { title: "Factures", subtitle: "Suivez vos paiements et gérez vos clients.", eyebrow: "VENTES & CLIENTS" },
  planning: { title: "Votre planning", subtitle: "Toutes vos tâches, organisées dans un tableau simple.", eyebrow: "ORGANISATION" },
  "rendez-vous": { title: "Rendez-vous", subtitle: "Vos prochains rendez-vous, au même endroit.", eyebrow: "AGENDA" },
  temps: { title: "Gestion du temps", subtitle: "Planifiez vos journées et ajustez votre semaine en un clic.", eyebrow: "ORGANISATION DE LA SEMAINE" },
};

const modalTitles: Record<Section, { heading: string; description: string }> = {
  argent: { heading: "Ajouter une opération", description: "Enregistrez une recette ou une dépense." },
  factures: { heading: "Créer une facture", description: "Ajoutez une facture à votre suivi." },
  planning: { heading: "Ajouter une tâche", description: "Notez ce que vous souhaitez faire." },
  "rendez-vous": { heading: "Nouveau rendez-vous", description: "Ajoutez un rendez-vous à votre agenda." },
  temps: { heading: "Nouveau créneau", description: "Ajoutez une tâche ou une activité à votre semaine." },
  dashboard: { heading: "Nouvelle opération", description: "Enregistrez une recette ou une dépense." },
};

const money = (amount: number) =>
  new Intl.NumberFormat("fr-MA", { style: "currency", currency: "MAD", maximumFractionDigits: 0 }).format(amount);

function dateLabel(date: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return new Intl.DateTimeFormat("fr-MA", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${date}T12:00:00`));
  }
  return date || "À définir";
}

function parsedDate(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const match = value.match(/^(\d{1,2})\s+([a-zéû.]+)\s+(\d{4})$/i);
  if (!match) return null;
  const months = ["janv", "févr", "mars", "avr", "mai", "juin", "juil", "août", "sept", "oct", "nov", "déc"];
  const month = months.findIndex((name) => name === match[2].toLocaleLowerCase("fr").replace(/\.$/, ""));
  if (month < 0) return null;
  return `${match[3]}-${String(month + 1).padStart(2, "0")}-${match[1].padStart(2, "0")}`;
}

function dateInputValue(value: string) {
  return parsedDate(value) ?? dateToISO(new Date());
}

function dateToISO(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function weekStart(date: Date) {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday;
}

function weekDates(offset: number) {
  const start = weekStart(new Date());
  start.setDate(start.getDate() + offset * 7);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return dateToISO(date);
  });
}

function demoSchedule(): ScheduleBlock[] {
  const dates = weekDates(0);
  const examples: Omit<ScheduleBlock, "id" | "date">[] = [
    { title: "Planifier la semaine", start: "08:00", end: "10:00", type: "task" },
    { title: "Répondre aux e-mails", start: "10:00", end: "11:00", type: "remote" },
    { title: "Pause déjeuner", start: "12:00", end: "13:00", type: "break" },
    { title: "Point avec Yasmine", start: "14:00", end: "15:00", type: "meeting" },
    { title: "Préparer les factures", start: "09:00", end: "11:00", type: "task" },
    { title: "Temps personnel", start: "15:00", end: "16:00", type: "personal" },
    { title: "Travail concentré", start: "08:00", end: "11:00", type: "task" },
  ];
  return examples.map((item, index) => ({ ...item, id: `week-demo-${index}`, date: dates[index] }));
}

export function Workspace({ section }: { section: Section }) {
  const [store, setStore] = useState<Store>(isLocalDemo ? seed : emptyStore);
  const [modal, setModal] = useState(false);
  const [editingRecord, setEditingRecord] = useState<EditableRecord | null>(null);
  const [scheduleDraft, setScheduleDraft] = useState<ScheduleDraft | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const [logoutError, setLogoutError] = useState("");
  const [guideOpen, setGuideOpen] = useState(false);
  const [workspaceError, setWorkspaceError] = useState("");
  const [workspaceLoading, setWorkspaceLoading] = useState(!isLocalDemo);
  const loaded = useRef(false);
  const profile = useUserProfile();
  const storageKey = `${STORAGE_KEY}:${profile.id}`;
  const router = useRouter();
  const page = section === "dashboard"
    ? {
      ...titleBySection.dashboard,
      title: profile.nom.trim() ? `Bonjour, ${profile.nom.trim().split(/\s+/)[0]}` : "Bonjour",
      eyebrow: new Intl.DateTimeFormat("fr-MA", { weekday: "long", day: "2-digit", month: "long", year: "numeric" }).format(new Date()).toLocaleUpperCase("fr-MA"),
    }
    : titleBySection[section];

  useEffect(() => {
    let cancelled = false;
    loaded.current = false;
    if (!isLocalDemo) {
      async function loadWorkspace() {
        try {
          const response = await fetch("/api/workspace", { cache: "no-store" });
          const result = await response.json() as { store?: Store; error?: string };
          if (!response.ok || !result.store) throw new Error(result.error ?? "Impossible de charger vos données.");
          if (cancelled) return;
          setWorkspaceError("");
          setStore(result.store);
          loaded.current = true;
        } catch (error) {
          if (!cancelled) setWorkspaceError(error instanceof Error ? error.message : "Impossible de charger vos données.");
        } finally {
          if (!cancelled) setWorkspaceLoading(false);
        }
      }
      void loadWorkspace();
      return () => { cancelled = true; };
    }

    let restored = seed;
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<Store>;
        restored = {
          operations: parsed.operations ?? seed.operations,
          tasks: parsed.tasks ?? seed.tasks,
          schedule: parsed.schedule ?? demoSchedule(),
          appointments: parsed.appointments ?? seed.appointments,
          invoices: parsed.invoices ?? seed.invoices,
        };
      } else {
        restored = { ...seed, schedule: demoSchedule() };
      }
    } catch {
      window.localStorage.removeItem(storageKey);
    }
    const timer = window.setTimeout(() => {
      setWorkspaceError("");
      setStore(restored);
      loaded.current = true;
    }, 0);
    return () => window.clearTimeout(timer);
  }, [storageKey]);

  useEffect(() => {
    if (isLocalDemo && loaded.current) window.localStorage.setItem(storageKey, JSON.stringify(store));
  }, [store, storageKey]);

  const income = useMemo(() => store.operations.filter((item) => item.kind === "income").reduce((sum, item) => sum + item.amount, 0), [store.operations]);
  const expense = useMemo(() => store.operations.filter((item) => item.kind === "expense").reduce((sum, item) => sum + item.amount, 0), [store.operations]);

  async function saveRemoteRecord<T>(entity: "operation" | "task" | "schedule" | "appointment" | "invoice", record: unknown, id?: string): Promise<T> {
    const response = await fetch("/api/workspace", {
      method: id ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entity, id, record }),
    });
    const result = await response.json() as { record?: T; error?: string };
    if (!response.ok || !result.record) throw new Error(result.error ?? "La modification n’a pas pu être enregistrée.");
    return result.record;
  }

  async function deleteRemoteRecord(entity: "operation" | "task" | "schedule" | "appointment" | "invoice", id: string) {
    const response = await fetch("/api/workspace", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entity, id }),
    });
    const result = await response.json() as { error?: string };
    if (!response.ok) throw new Error(result.error ?? "La suppression n’a pas pu être enregistrée.");
  }

  async function addRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const id = crypto.randomUUID();
    const formSection = section === "dashboard" ? "argent" : section;
    setWorkspaceError("");
    try {
    if (formSection === "argent") {
      const operation: Operation = {
        id: editingRecord?.id ?? id,
        label: String(data.get("label")),
        category: String(data.get("category")),
        date: String(data.get("date")),
        amount: Number(data.get("amount")),
        kind: data.get("kind") === "income" ? "income" : "expense",
      };
      const saved = isLocalDemo ? operation : await saveRemoteRecord<Operation>("operation", operation, editingRecord?.id);
      setStore((current) => ({ ...current, operations: editingRecord
        ? current.operations.map((item) => item.id === editingRecord.id ? saved : item)
        : [saved, ...current.operations] }));
    } else if (formSection === "planning") {
      const task: Task = {
        id: editingRecord?.id ?? id,
        title: String(data.get("title")),
        date: String(data.get("date")),
        time: String(data.get("time")),
        done: editingRecord && "done" in editingRecord ? editingRecord.done : false,
      };
      const saved = isLocalDemo ? task : await saveRemoteRecord<Task>("task", task, editingRecord?.id);
      setStore((current) => ({ ...current, tasks: editingRecord
        ? current.tasks.map((item) => item.id === editingRecord.id ? saved : item)
        : [...current.tasks, saved] }));
    } else if (formSection === "rendez-vous") {
      const appointment: Appointment = {
        id: editingRecord?.id ?? id,
        title: String(data.get("title")),
        person: String(data.get("person")),
        date: String(data.get("date")),
        time: String(data.get("time")),
        place: String(data.get("place")),
      };
      const saved = isLocalDemo ? appointment : await saveRemoteRecord<Appointment>("appointment", appointment, editingRecord?.id);
      setStore((current) => ({ ...current, appointments: editingRecord
        ? current.appointments.map((item) => item.id === editingRecord.id ? saved : item)
        : [...current.appointments, saved] }));
    } else if (formSection === "factures") {
      const n = String(Number(currentInvoiceNumber(store.invoices)) + 1).padStart(3, "0");
      const invoice = editingRecord && "status" in editingRecord ? editingRecord : null;
      const invoiceId = invoice?.id ?? `${new Date().getFullYear()}-${n}`;
      const rawStatus = String(data.get("status"));
      const status: Invoice["status"] = rawStatus === "Payée" || rawStatus === "En retard" ? rawStatus : "En attente";
      if (!isLocalDemo && invoice && !invoice.databaseId) throw new Error("Cette facture ne possède pas d’identifiant Supabase.");
      const value: Invoice = {
        id: invoiceId,
        ...(invoice?.databaseId ? { databaseId: invoice.databaseId } : {}),
        client: String(data.get("client")),
        date: invoice?.date ?? dateToISO(new Date()),
        due: String(data.get("due")),
        amount: Number(data.get("amount")),
        status: invoice ? status : "En attente",
      };
      const saved = isLocalDemo
        ? value
        : await saveRemoteRecord<Invoice>("invoice", value, invoice?.databaseId);
      setStore((current) => ({
        ...current,
        invoices: invoice
          ? current.invoices.map((item) => item.id === invoice.id ? saved : item)
          : [saved, ...current.invoices],
      }));
    }
    setModal(false);
    setEditingRecord(null);
    setScheduleDraft(null);
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : "La modification n’a pas pu être enregistrée.");
    }
  }

  function editRecord(record: EditableRecord) {
    setEditingRecord(record);
    setModal(true);
  }

  async function deleteRecord(record: EditableRecord) {
    const label = "label" in record ? record.label : "title" in record ? record.title : `Facture ${record.id}`;
    if (!window.confirm(`Supprimer « ${label} » ? Cette action est définitive.`)) return;
    setWorkspaceError("");
    try {
      if ("kind" in record) {
        if (!isLocalDemo) await deleteRemoteRecord("operation", record.id);
        setStore((current) => ({ ...current, operations: current.operations.filter((item) => item.id !== record.id) }));
      } else if ("done" in record) {
        if (!isLocalDemo) await deleteRemoteRecord("task", record.id);
        setStore((current) => ({ ...current, tasks: current.tasks.filter((item) => item.id !== record.id) }));
      } else if ("person" in record) {
        if (!isLocalDemo) await deleteRemoteRecord("appointment", record.id);
        setStore((current) => ({ ...current, appointments: current.appointments.filter((item) => item.id !== record.id) }));
      } else {
        const databaseId = record.databaseId ?? record.id;
        if (!isLocalDemo) await deleteRemoteRecord("invoice", databaseId);
        setStore((current) => ({ ...current, invoices: current.invoices.filter((item) => item.id !== record.id) }));
      }
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : "La suppression n’a pas pu être enregistrée.");
    }
  }

  async function saveSchedule(data: FormData, draft: ScheduleDraft | null) {
    if (!draft) return;
    const block: ScheduleBlock = {
      id: draft.block?.id ?? crypto.randomUUID(),
      title: String(data.get("title")).trim(),
      date: String(data.get("date")),
      start: String(data.get("start")),
      end: String(data.get("end")),
      type: String(data.get("type")) as ScheduleBlock["type"],
    };
    setWorkspaceError("");
    try {
      const saved = isLocalDemo ? block : await saveRemoteRecord<ScheduleBlock>("schedule", block, draft.block?.id);
      setStore((current) => ({
        ...current,
        schedule: draft.block
          ? current.schedule.map((item) => item.id === draft.block?.id ? saved : item)
          : [...current.schedule, saved],
      }));
      setScheduleDraft(null);
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : "Le créneau n’a pas pu être enregistré.");
    }
  }

  async function deleteSchedule(id: string) {
    setWorkspaceError("");
    try {
      if (!isLocalDemo) await deleteRemoteRecord("schedule", id);
      setStore((current) => ({ ...current, schedule: current.schedule.filter((item) => item.id !== id) }));
      setScheduleDraft(null);
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : "Le créneau n’a pas pu être supprimé.");
    }
  }

  async function toggleTask(id: string) {
    const task = store.tasks.find((item) => item.id === id);
    if (!task) return;
    setWorkspaceError("");
    try {
      const updated = { ...task, done: !task.done };
      const saved = isLocalDemo ? updated : await saveRemoteRecord<Task>("task", updated, id);
      setStore((current) => ({ ...current, tasks: current.tasks.map((item) => item.id === id ? saved : item) }));
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : "L’état de la tâche n’a pas pu être enregistré.");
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
    const { error } = await createSupabaseBrowserClient().auth.signOut();
    if (error) {
      setLogoutError("La déconnexion n’a pas fonctionné. Réessayez.");
      return;
    }
    router.replace("/login");
    router.refresh();
  }

  const actionLabel: Record<Section, string> = {
    dashboard: "Nouvelle opération",
    argent: "Ajouter une opération",
    factures: "Créer une facture",
    planning: "Ajouter une tâche",
    temps: "Nouveau créneau",
    "rendez-vous": "Nouveau rendez-vous",
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link className="brand" href="/" aria-label="Quotidien, accueil">
          <span className="brand-mark"><Check size={21} strokeWidth={2.6} /></span>
          <span><span className="brand-name">quotidien</span><span className="brand-caption">Votre espace, en équilibre</span></span>
        </Link>
        <div className="nav-label">Espace de travail</div>
        <nav className="nav-list" aria-label="Navigation principale">
          {links.map(({ id, label, href, icon: Icon }) => (
            <Link key={id} href={href} className={`nav-link ${section === id ? "active" : ""}`}>
              <Icon strokeWidth={1.8} />{label}
              {id === "factures" && section === id ? <span className="nav-count">3</span> : null}
            </Link>
          ))}
        </nav>
        <div className="nav-label account-nav-label">Compte</div>
        <nav className="nav-list" aria-label="Gestion du compte">
          <Link href="/mon-profil" className="nav-link"><UserRound strokeWidth={1.8} />Mon profil</Link>
          {profile.role === "admin" ? <Link href="/admin" className="nav-link"><Shield strokeWidth={1.8} />Administration SaaS</Link> : null}
        </nav>
        <div className="sidebar-spacer" />
        <div className="help-card">
          <strong>Un peu d’aide ?</strong>
          <p>Découvrez comment tirer le meilleur de Quotidien.</p>
          <button type="button" onClick={() => setGuideOpen(true)}>Voir le guide <span aria-hidden="true">→</span></button>
        </div>
        <Link href="/mon-profil" className="user-row">
          <ProfileAvatar url={profile.photo_url} name={profile.nom || profile.email} />
          <span className="user-meta"><strong>{profile.nom || profile.email}</strong><span>{profile.entreprise || profile.email}</span></span>
          <ChevronDown size={15} color="#849087" />
        </Link>
        <button className="sign-out-button" type="button" onClick={signOut}><LogOut size={14} />Déconnexion</button>
        {logoutError ? <p className="form-error" role="alert">{logoutError}</p> : null}
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs">Mon espace <span aria-hidden="true">/</span> <strong>{links.find((item) => item.id === section)?.label}</strong></div>
          <div className="top-actions">
            <PwaInstallButton />
            <Link href="/mon-profil" className="icon-button" aria-label="Mon profil"><UserRound size={16} /></Link>
          </div>
        </header>

        <div className="content">
          <div className="page-heading">
            <div><p className="eyebrow">{page.eyebrow}</p><h1>{page.title}</h1><p className="subtitle">{page.subtitle}</p></div>
            <button className="primary-button" aria-label={actionLabel[section]} title={actionLabel[section]} onClick={() => section === "temps" ? setScheduleDraft({ date: weekDates(weekOffset)[0], start: "09:00" }) : setModal(true)} type="button"><Plus /><span>{actionLabel[section]}</span></button>
          </div>
          {workspaceLoading ? <div className="notice" role="status">Chargement de vos données…</div> : null}
          {workspaceError ? <div className="notice form-error" role="alert">{workspaceError}</div> : null}

          {section === "dashboard" && <Dashboard store={store} onEdit={editRecord} onDelete={deleteRecord} />}
          {section === "argent" && <Finance store={store} income={income} expense={expense} onAdd={() => setModal(true)} onEdit={editRecord} onDelete={deleteRecord} />}
          {section === "factures" && <Invoices invoices={store.invoices} onEdit={editRecord} onDelete={deleteRecord} />}
          {section === "planning" && <Planning tasks={store.tasks} toggleTask={toggleTask} onEdit={editRecord} onDelete={deleteRecord} />}
          {section === "temps" && <TimePlanner blocks={store.schedule} weekOffset={weekOffset} onWeekChange={setWeekOffset} onAdd={(date, start) => setScheduleDraft({ date, start })} onEdit={(block) => setScheduleDraft({ block, date: block.date, start: block.start })} />}
          {section === "rendez-vous" && <Appointments appointments={store.appointments} onEdit={editRecord} onDelete={deleteRecord} />}
        </div>
      </main>

      <nav className="mobile-nav" aria-label="Navigation mobile">
        {links.map(({ id, label, href, icon: Icon }) => <Link key={id} href={href} className={section === id ? "active" : ""}><Icon strokeWidth={1.8} /><span>{id === "dashboard" ? "Accueil" : label}</span></Link>)}
      </nav>
      {modal && <RecordModal section={section} record={editingRecord} onClose={() => { setModal(false); setEditingRecord(null); }} onSubmit={addRecord} />}
      {scheduleDraft && <ScheduleModal draft={scheduleDraft} onClose={() => setScheduleDraft(null)} onSave={(event) => {
        event.preventDefault();
        void saveSchedule(new FormData(event.currentTarget), scheduleDraft);
      }} onDelete={scheduleDraft.block ? () => deleteSchedule(scheduleDraft.block!.id) : undefined} />}
      {guideOpen && <QuickGuideModal onClose={() => setGuideOpen(false)} />}
    </div>
  );
}

function currentInvoiceNumber(invoices: Invoice[]) {
  return invoices.reduce((max, invoice) => Math.max(max, Number(invoice.id.split("-").pop()) || 0), 0);
}

function cashflowMonths(operations: Operation[], period: "six-months" | "year" | "month", selectedMonth: string): CashflowMonth[] {
  const now = new Date();
  let start: Date;
  let count: number;
  if (period === "year") {
    start = new Date(now.getFullYear(), 0, 1);
    count = 12;
  } else if (period === "month") {
    const match = selectedMonth.match(/^(\d{4})-(\d{2})$/);
    const year = match ? Number(match[1]) : now.getFullYear();
    const month = match ? Number(match[2]) - 1 : now.getMonth();
    start = new Date(year, month, 1);
    count = 1;
  } else {
    start = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    count = 6;
  }

  const totals = new Map<string, { income: number; expense: number }>();
  const dates = Array.from({ length: count }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth() + index, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    totals.set(key, { income: 0, expense: 0 });
    return { date, key };
  });

  for (const operation of operations) {
    const parsed = parsedDate(operation.date);
    if (!parsed) continue;
    const key = parsed.slice(0, 7);
    const total = totals.get(key);
    if (!total) continue;
    if (operation.kind === "income") total.income += operation.amount;
    else total.expense += operation.amount;
  }

  return dates.map(({ date, key }) => ({
    date,
    label: new Intl.DateTimeFormat("fr-MA", { month: "short" }).format(date).replace(/\.$/, ""),
    ...(totals.get(key) ?? { income: 0, expense: 0 }),
  }));
}

function Dashboard({ store, onEdit, onDelete }: {
  store: Store;
  onEdit: (record: EditableRecord) => void;
  onDelete: (record: EditableRecord) => void;
}) {
  const [period, setPeriod] = useState<"six-months" | "year" | "month">("six-months");
  const [selectedMonth, setSelectedMonth] = useState(dateToISO(new Date()).slice(0, 7));
  const months = useMemo(() => cashflowMonths(store.operations, period, selectedMonth), [store.operations, period, selectedMonth]);
  const income = months.reduce((sum, month) => sum + month.income, 0);
  const expense = months.reduce((sum, month) => sum + month.expense, 0);
  const pendingInvoices = store.invoices.filter((invoice) => invoice.status === "En attente");
  const pendingInvoiceAmount = pendingInvoices.reduce((sum, invoice) => sum + invoice.amount, 0);
  const periodLabel = period === "six-months"
    ? "des 6 derniers mois"
    : period === "year"
      ? "de cette année"
      : `de ${new Intl.DateTimeFormat("fr-MA", { month: "long", year: "numeric" }).format(new Date(`${selectedMonth}-01T12:00:00`))}`;
  return <>
    <div className="stats-grid">
      <Stat label={`Revenus ${periodLabel}`} value={money(income)} foot="Sur la période sélectionnée" icon={<ArrowDownLeft />} />
      <Stat label={`Dépenses ${periodLabel}`} value={money(expense)} foot="Sur la période sélectionnée" icon={<ArrowUpRight />} />
      <Stat label="Factures en attente" value={money(pendingInvoiceAmount)} foot={<><b>{pendingInvoices.length} {pendingInvoices.length === 1 ? "facture" : "factures"}</b> à encaisser</>} icon={<FileText />} />
      <Stat label="Solde sur la période" value={money(income - expense)} foot="Revenus moins dépenses" icon={<Wallet />} />
    </div>
    <div className="dashboard-grid">
      <section className="panel">
        <div className="panel-heading">
          <div><h2>Évolution de votre trésorerie</h2><p>Revenus et dépenses {periodLabel}</p></div>
          <div className="chart-period-controls">
            <select className="period-select" aria-label="Période" value={period} onChange={(event) => {
              const value = event.target.value;
              if (value === "six-months" || value === "year" || value === "month") setPeriod(value);
            }}>
              <option value="six-months">6 derniers mois</option>
              <option value="year">Cette année</option>
              <option value="month">Choisir un mois</option>
            </select>
            {period === "month" ? <input className="period-month" type="month" aria-label="Choisir le mois" value={selectedMonth} onChange={(event) => setSelectedMonth(event.target.value || selectedMonth)} /> : null}
          </div>
        </div>
        <CashflowChart months={months} />
        <div className="legend"><span><i /> Revenus</span><span><i /> Dépenses</span></div>
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>À venir</h2><p>Vos prochains rendez-vous</p></div><Link href="/rendez-vous" className="text-link">Tout voir →</Link></div>
        <div className="agenda-list">
          {store.appointments.slice(0, 3).map((appointment) => <AgendaItem key={appointment.id} time={appointment.time} title={appointment.title} meta={`${appointment.person} · ${appointment.place}`} />)}
        </div>
      </section>
    </div>
    <section className="panel table-panel">
      <div className="panel-heading"><div><h2>Dernières opérations</h2><p>Les mouvements récents de votre compte</p></div><Link href="/argent" className="text-link">Voir toutes les opérations →</Link></div>
      <OperationsTable operations={store.operations.slice(0, 4)} onEdit={onEdit} onDelete={onDelete} />
    </section>
  </>;
}

function Finance({ store, income, expense, onAdd, onEdit, onDelete }: {
  store: Store;
  income: number;
  expense: number;
  onAdd: () => void;
  onEdit: (record: EditableRecord) => void;
  onDelete: (record: EditableRecord) => void;
}) {
  return <>
    <div className="notice">{isLocalDemo ? "Mode de démonstration : ces données restent enregistrées dans ce navigateur." : "Les montants sont affichés en dirhams marocains (MAD) et enregistrés dans votre compte."}</div>
    <div className="module-summary" style={{ marginBottom: 17 }}>
      <div className="summary-chip"><span>Revenus enregistrés</span><strong className="positive">{money(income)}</strong></div>
      <div className="summary-chip"><span>Dépenses enregistrées</span><strong>{money(expense)}</strong></div>
      <div className="summary-chip"><span>Solde</span><strong>{money(income - expense)}</strong></div>
    </div>
    <section className="panel table-panel">
      <div className="panel-heading"><div><h2>Toutes les opérations</h2><p>Recettes et dépenses récentes</p></div><button className="primary-button" aria-label="Ajouter une opération" onClick={onAdd} type="button"><Plus /><span>Ajouter</span></button></div>
      <OperationsTable operations={store.operations} onEdit={onEdit} onDelete={onDelete} />
    </section>
  </>;
}

function Invoices({ invoices, onEdit, onDelete }: {
  invoices: Invoice[];
  onEdit: (record: EditableRecord) => void;
  onDelete: (record: EditableRecord) => void;
}) {
  const total = invoices.reduce((sum, invoice) => sum + invoice.amount, 0);
  return <>
    <div className="notice">{isLocalDemo ? "Mode de démonstration : ne transmettez pas ces exemples comme de vraies factures." : "Les factures sont enregistrées avec une TVA de 0 %. Vérifiez et configurez vos règles de TVA avant toute émission réelle."}</div>
    <div className="stats-grid">
      <Stat label="Total facturé" value={money(total)} foot="Sur les factures visibles" icon={<FileText />} />
      <Stat label="En attente" value={money(invoices.filter((invoice) => invoice.status === "En attente").reduce((sum, invoice) => sum + invoice.amount, 0))} foot="À encaisser" icon={<Clock3 />} />
      <Stat label="Factures payées" value={`${invoices.filter((invoice) => invoice.status === "Payée").length}`} foot="Sur la période" icon={<Check />} />
      <Stat label="Clients" value={`${new Set(invoices.map((invoice) => invoice.client)).size}`} foot="Dans votre carnet" icon={<Wallet />} />
    </div>
    <section className="panel table-panel">
      <div className="panel-heading"><div><h2>Toutes les factures</h2><p>Le suivi de vos factures clients</p></div></div>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>Numéro</th><th>Client</th><th>Date</th><th>Échéance</th><th>Statut</th><th style={{ textAlign: "right" }}>Montant TTC</th><th>Actions</th></tr></thead><tbody>
        {invoices.map((invoice) => <tr key={invoice.id}><td className="table-title">#{invoice.id}</td><td>{invoice.client}</td><td>{dateLabel(invoice.date)}</td><td>{dateLabel(invoice.due)}</td><td><Status value={invoice.status} /></td><td className="table-title" style={{ textAlign: "right" }}>{money(invoice.amount)}</td><td><RowActions label={`la facture ${invoice.id}`} onEdit={() => onEdit(invoice)} onDelete={() => onDelete(invoice)} /></td></tr>)}
        {invoices.length === 0 && <tr><td className="empty-state" colSpan={7}>Aucune facture enregistrée.</td></tr>}
      </tbody></table></div>
    </section>
  </>;
}

function Planning({ tasks, toggleTask, onEdit, onDelete }: {
  tasks: Task[];
  toggleTask: (id: string) => void;
  onEdit: (record: EditableRecord) => void;
  onDelete: (record: EditableRecord) => void;
}) {
  const completed = tasks.filter((task) => task.done).length;
  return <>
    <div className="module-summary" style={{ marginBottom: 17 }}>
      <div className="summary-chip"><span>Tâches au total</span><strong>{tasks.length}</strong></div>
      <div className="summary-chip"><span>À faire</span><strong>{tasks.length - completed}</strong></div>
      <div className="summary-chip"><span>Terminées</span><strong>{completed}</strong></div>
    </div>
    <section className="panel table-panel">
      <div className="panel-heading"><div><h2>Mes tâches</h2><p>Cliquez sur la case pour marquer une tâche comme terminée</p></div><ListTodo size={18} color="#668174" /></div>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>Fait</th><th>Tâche</th><th>Date</th><th>Heure</th><th>État</th><th>Actions</th></tr></thead><tbody>
        {tasks.map((task) => <tr key={task.id}><td><input className="task-check" type="checkbox" checked={task.done} onChange={() => toggleTask(task.id)} aria-label={`Marquer ${task.title} comme ${task.done ? "à faire" : "terminée"}`} /></td><td className={task.done ? "task-done" : "table-title"}>{task.title}</td><td>{dateLabel(task.date)}</td><td>{task.time}</td><td><Status value={task.done ? "Terminée" : "À faire"} /></td><td><RowActions label={`la tâche ${task.title}`} onEdit={() => onEdit(task)} onDelete={() => onDelete(task)} /></td></tr>)}
        {tasks.length === 0 && <tr><td className="empty-state" colSpan={6}>Aucune tâche planifiée.</td></tr>}
      </tbody></table></div>
    </section>
  </>;
}

const scheduleKinds: Record<ScheduleBlock["type"], { label: string; className: string }> = {
  task: { label: "Tâche", className: "schedule-task" },
  meeting: { label: "Rendez-vous", className: "schedule-meeting" },
  break: { label: "Pause", className: "schedule-break" },
  remote: { label: "Télétravail", className: "schedule-remote" },
  personal: { label: "Personnel", className: "schedule-personal" },
  leave: { label: "Congé", className: "schedule-leave" },
};

const DAY_START = 8;
const DAY_END = 20;
const HOUR_HEIGHT = 58;

function TimePlanner({
  blocks,
  weekOffset,
  onWeekChange,
  onAdd,
  onEdit,
}: {
  blocks: ScheduleBlock[];
  weekOffset: number;
  onWeekChange: (offset: number) => void;
  onAdd: (date: string, start: string) => void;
  onEdit: (block: ScheduleBlock) => void;
}) {
  const [visibleDates, setVisibleDates] = useState<string[]>([]);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisibleDates(weekDates(weekOffset)), 0);
    return () => window.clearTimeout(timer);
  }, [weekOffset]);
  const days = Array.from({ length: 7 }, (_, index) => visibleDates[index] ?? "");
  const weekLabel = new Intl.DateTimeFormat("fr-MA", { day: "numeric", month: "short", year: "numeric" });
  const weekRange = visibleDates.length === 7
    ? `${weekLabel.format(new Date(`${visibleDates[0]}T12:00:00`))} – ${weekLabel.format(new Date(`${visibleDates[6]}T12:00:00`))}`
    : "Chargement de la semaine…";
  const hours = Array.from({ length: DAY_END - DAY_START }, (_, index) => DAY_START + index);
  const currentWeekBlocks = blocks.filter((block) => visibleDates.includes(block.date));
  const totalHours = currentWeekBlocks.reduce((sum, block) => {
    const [startHour, startMinute] = block.start.split(":").map(Number);
    const [endHour, endMinute] = block.end.split(":").map(Number);
    return sum + (endHour * 60 + endMinute - startHour * 60 - startMinute) / 60;
  }, 0);

  return <>
    <div className="notice">Cliquez sur une case horaire pour créer un créneau, ou sur une activité pour la modifier. Vos changements sont enregistrés dans ce navigateur.</div>
    <div className="module-summary time-summary">
      <div className="summary-chip"><span>Activités planifiées</span><strong>{currentWeekBlocks.length}</strong></div>
      <div className="summary-chip"><span>Temps planifié</span><strong>{Number.isInteger(totalHours) ? totalHours : totalHours.toFixed(1)} h</strong></div>
      <div className="summary-chip"><span>Semaine affichée</span><strong>{weekRange}</strong></div>
    </div>
    <section className="panel time-panel">
      <div className="time-toolbar">
        <div><h2>Mon planning hebdomadaire</h2><p>Organisez vos journées heure par heure</p></div>
        <div className="week-controls">
          <button type="button" className="week-arrow" aria-label="Semaine précédente" onClick={() => onWeekChange(weekOffset - 1)}><ChevronLeft size={17} /></button>
          <span>{weekRange}</span>
          <button type="button" className="week-arrow" aria-label="Semaine suivante" onClick={() => onWeekChange(weekOffset + 1)}><ChevronRight size={17} /></button>
          {weekOffset !== 0 && <button type="button" className="text-link week-today" onClick={() => onWeekChange(0)}>Cette semaine</button>}
        </div>
      </div>
      <div className="time-scroll">
        <div className="time-grid" style={{ gridTemplateRows: `48px repeat(${hours.length}, ${HOUR_HEIGHT}px)` }}>
          <div className="time-corner" />
          {days.map((date, index) => {
            const day = date ? new Date(`${date}T12:00:00`) : null;
            return <div key={date || `day-${index}`} className={`time-day-heading ${day && (day.getDay() === 0 || day.getDay() === 6) ? "weekend" : ""}`} style={{ gridColumn: index + 2, gridRow: 1 }}>
              <span>{day ? new Intl.DateTimeFormat("fr-MA", { weekday: "short" }).format(day).replace(".", "") : ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"][index]}</span>
              <strong>{day ? new Intl.DateTimeFormat("fr-MA", { day: "2-digit", month: "2-digit" }).format(day) : ""}</strong>
            </div>;
          })}
          {hours.map((hour, index) => <div key={`hour-${hour}`} className="time-hour" style={{ gridColumn: 1, gridRow: index + 2 }}>{String(hour).padStart(2, "0")}:00</div>)}
          {days.map((date, index) => {
            const day = date ? new Date(`${date}T12:00:00`) : null;
            return <div key={date || `slots-${index}`} className={`time-day-column ${day && (day.getDay() === 0 || day.getDay() === 6) ? "weekend" : ""}`} style={{ gridColumn: index + 2, gridRow: `2 / span ${hours.length}` }}>
              <div className="time-slot-stack">
                {hours.map((hour) => <button key={`${date}-${hour}`} type="button" className="time-empty-slot" aria-label={`Ajouter un créneau ${String(hour).padStart(2, "0")}:00, ${date ? dateLabel(date) : ""}`} disabled={!date} onClick={() => onAdd(date, `${String(hour).padStart(2, "0")}:00`)} />)}
              </div>
              {currentWeekBlocks.filter((block) => block.date === date).map((block) => {
                const [startHour, startMinute] = block.start.split(":").map(Number);
                const [endHour, endMinute] = block.end.split(":").map(Number);
                const top = ((startHour * 60 + startMinute) - DAY_START * 60) * HOUR_HEIGHT / 60;
                const height = Math.max(34, ((endHour * 60 + endMinute) - (startHour * 60 + startMinute)) * HOUR_HEIGHT / 60 - 4);
                const kind = scheduleKinds[block.type];
                return <button key={block.id} type="button" className={`time-block ${kind.className}`} style={{ top, height }} onClick={() => onEdit(block)} aria-label={`Modifier ${block.title}, ${block.start} à ${block.end}`}>
                  <span className="time-block-time">{block.start}–{block.end}</span><strong>{block.title}</strong><span className="time-block-kind">{kind.label}</span><Pencil size={11} className="time-block-edit" />
                </button>;
              })}
            </div>;
          })}
        </div>
      </div>
      <div className="time-legend">{Object.entries(scheduleKinds).map(([key, kind]) => <span key={key}><i className={kind.className} />{kind.label}</span>)}</div>
    </section>
  </>;
}

function ScheduleModal({
  draft,
  onClose,
  onSave,
  onDelete,
}: {
  draft: ScheduleDraft;
  onClose: () => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
  onDelete?: () => void;
}) {
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const data = new FormData(form);
    if (String(data.get("end")) <= String(data.get("start"))) {
      event.preventDefault();
      setError("L’heure de fin doit être après l’heure de début.");
      return;
    }
    setError("");
    onSave(event);
  }
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="modal" role="dialog" aria-modal="true" aria-labelledby="schedule-modal-heading">
      <div className="modal-title"><div><h2 id="schedule-modal-heading">{draft.block ? "Modifier le créneau" : "Ajouter un créneau"}</h2><p>Planifiez une activité dans votre semaine.</p></div><button type="button" className="close-button" onClick={onClose} aria-label="Fermer"><X size={18} /></button></div>
      <form onSubmit={submit}>
        <div className="form-grid">
          <Field label="Tâche ou activité" name="title" placeholder="Ex. Préparer les commandes" defaultValue={draft.block?.title} required full />
          <Field label="Date" name="date" type="date" defaultValue={draft.date} required />
          <div className="form-field"><label htmlFor="schedule-type">Type</label><select id="schedule-type" name="type" defaultValue={draft.block?.type ?? "task"}>{Object.entries(scheduleKinds).map(([key, kind]) => <option key={key} value={key}>{kind.label}</option>)}</select></div>
          <Field label="Début" name="start" type="time" defaultValue={draft.block?.start ?? draft.start} required />
          <Field label="Fin" name="end" type="time" defaultValue={draft.block?.end ?? `${String(Number(draft.start.slice(0, 2) || 9) + 1).padStart(2, "0")}:00`} required />
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          {onDelete && <button type="button" className="delete-button" onClick={onDelete}>Supprimer</button>}
          <span className="form-actions-spacer" />
          <button type="button" className="secondary-button" onClick={onClose}>Annuler</button>
          <button type="submit" className="primary-button"><Check size={14} /> Enregistrer</button>
        </div>
      </form>
    </section>
  </div>;
}

function Appointments({ appointments, onEdit, onDelete }: {
  appointments: Appointment[];
  onEdit: (record: EditableRecord) => void;
  onDelete: (record: EditableRecord) => void;
}) {
  return <section className="panel table-panel">
    <div className="panel-heading"><div><h2>Mon agenda</h2><p>Rendez-vous à venir</p></div><CalendarDays size={18} color="#668174" /></div>
    <div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Heure</th><th>Objet</th><th>Avec</th><th>Lieu</th><th>Actions</th></tr></thead><tbody>
      {appointments.map((appointment) => <tr key={appointment.id}><td>{dateLabel(appointment.date)}</td><td>{appointment.time}</td><td className="table-title">{appointment.title}</td><td>{appointment.person}</td><td>{appointment.place}</td><td><RowActions label={`le rendez-vous ${appointment.title}`} onEdit={() => onEdit(appointment)} onDelete={() => onDelete(appointment)} /></td></tr>)}
      {appointments.length === 0 && <tr><td className="empty-state" colSpan={6}>Aucun rendez-vous prévu. Utilisez « Nouveau rendez-vous » pour en ajouter un.</td></tr>}
    </tbody></table></div>
  </section>;
}

function Stat({ label, value, foot, icon }: { label: string; value: string; foot: ReactNode; icon: ReactNode }) {
  return <div className="stat-card"><div className="stat-head"><span>{label}</span><span className="stat-icon">{icon}</span></div><div className="stat-value">{value}</div><div className="stat-foot">{foot}</div></div>;
}

function AgendaItem({ time, title, meta }: { time: string; title: string; meta: string }) {
  return <div className="agenda-item"><span className="agenda-time">{time}</span><i className="agenda-line" /><span className="agenda-details"><strong>{title}</strong><span>{meta}</span></span><span className="agenda-badge">À venir</span></div>;
}

function OperationsTable({ operations, onEdit, onDelete }: {
  operations: Operation[];
  onEdit: (record: EditableRecord) => void;
  onDelete: (record: EditableRecord) => void;
}) {
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>Opération</th><th>Catégorie</th><th>Date</th><th style={{ textAlign: "right" }}>Montant</th><th>Actions</th></tr></thead><tbody>
    {operations.map((operation) => <tr key={operation.id}><td className="table-title">{operation.label}</td><td><span className="category-cell"><i className={`category-dot ${operation.kind === "income" ? "" : operation.category === "Logement" ? "orange" : "blue"}`} />{operation.category}</span></td><td>{dateLabel(operation.date)}</td><td className={`amount ${operation.kind === "income" ? "income" : ""}`}>{operation.kind === "income" ? "+" : "−"}{money(operation.amount)}</td><td><RowActions label={`l’opération ${operation.label}`} onEdit={() => onEdit(operation)} onDelete={() => onDelete(operation)} /></td></tr>)}
    {operations.length === 0 && <tr><td className="empty-state" colSpan={5}>Aucune opération enregistrée.</td></tr>}
  </tbody></table></div>;
}

function RowActions({ label, onEdit, onDelete }: { label: string; onEdit: () => void; onDelete: () => void }) {
  return <span className="row-actions">
    <button className="icon-button row-action-button" type="button" aria-label={`Modifier ${label}`} title="Modifier" onClick={onEdit}><Pencil size={14} /></button>
    <button className="icon-button row-action-button row-delete-button" type="button" aria-label={`Supprimer ${label}`} title="Supprimer" onClick={onDelete}><Trash2 size={14} /></button>
  </span>;
}

function Status({ value }: { value: string }) {
  const tone = value === "Payée" || value === "Terminée" ? "paid" : value === "En retard" ? "late" : "pending";
  return <span className={`status ${tone}`}>{value}</span>;
}

function CashflowChart({ months }: { months: CashflowMonth[] }) {
  const maximum = Math.max(1000, ...months.flatMap((month) => [month.income, month.expense]));
  const points = months.map((month, index) => ({
    ...month,
    x: months.length === 1 ? 315 : 45 + index * 495 / (months.length - 1),
    incomeY: 165 - month.income / maximum * 125,
    expenseY: 165 - month.expense / maximum * 125,
  }));
  const incomePath = points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.incomeY}`).join(" ");
  const expensePath = points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.expenseY}`).join(" ");
  const firstPoint = points[0];
  const lastPoint = points[points.length - 1];
  const areaPath = firstPoint && lastPoint ? `${incomePath} L ${lastPoint.x} 165 L ${firstPoint.x} 165 Z` : "";
  const gridValues = [maximum, maximum * 2 / 3, maximum / 3, 0];
  const axisLabel = (value: number) => value >= 1000 ? `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k` : String(Math.round(value));
  const periodLabel = months.length === 1
    ? new Intl.DateTimeFormat("fr-MA", { month: "long", year: "numeric" }).format(months[0].date)
    : `${months[0]?.label ?? ""} à ${months[months.length - 1]?.label ?? ""}`;

  return <div className="chart-wrap" role="img" aria-label={`Graphique des revenus et dépenses ${periodLabel}`}>
    <svg viewBox="0 0 600 220" preserveAspectRatio="none">
      <defs><linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#80ae8e" stopOpacity=".2" /><stop offset="1" stopColor="#80ae8e" stopOpacity="0" /></linearGradient></defs>
      {gridValues.map((value, index) => {
        const y = 30 + index * 45;
        return <g key={index}><line className="chart-grid" x1="42" x2="590" y1={y} y2={y} /><text className="chart-label" x="2" y={y + 3}>{axisLabel(value)}</text></g>;
      })}
      {points.map((point, index) => <text key={`${point.label}-${index}`} className="chart-label" textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"} x={point.x} y="205">{point.label}</text>)}
      <path className="chart-area" d={areaPath} />
      <path className="chart-line" d={incomePath} />
      <path d={expensePath} fill="none" stroke="#d6b985" strokeWidth="2" strokeDasharray="4 4" />
      {points.map((point, index) => <g key={`dot-${index}`}>
        <circle cx={point.x} cy={point.incomeY} r="3.5" fill="white" stroke="#3e8163" strokeWidth="2" />
        <circle cx={point.x} cy={point.expenseY} r="2.5" fill="#d6b985" />
      </g>)}
    </svg>
  </div>;
}

function RecordModal({ section, record, onClose, onSubmit }: {
  section: Section;
  record: EditableRecord | null;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const formSection = section === "dashboard" ? "argent" : section;
  const today = dateToISO(new Date());
  const content = record
    ? { heading: `Modifier ${formSection === "argent" ? "l’opération" : formSection === "planning" ? "la tâche" : formSection === "rendez-vous" ? "le rendez-vous" : "la facture"}`, description: "Mettez à jour les informations puis enregistrez." }
    : modalTitles[section];
  const operation = record && "kind" in record ? record : null;
  const task = record && "done" in record ? record : null;
  const appointment = record && "person" in record ? record : null;
  const invoice = record && "status" in record ? record : null;
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading">
      <div className="modal-title"><div><h2 id="modal-heading">{content.heading}</h2><p>{content.description}</p></div><button type="button" className="close-button" onClick={onClose} aria-label="Fermer"><X size={18} /></button></div>
      <form onSubmit={onSubmit}>
        {formSection === "argent" && <div className="form-grid">
          <Field label="Libellé" name="label" placeholder="Ex. Prestation client" defaultValue={operation?.label} required full />
          <Field label="Montant (MAD)" name="amount" type="number" placeholder="0" defaultValue={operation ? String(operation.amount) : undefined} required min="1" />
          <Field label="Date" name="date" type="date" defaultValue={operation ? dateInputValue(operation.date) : today} required />
          <div className="form-field"><label htmlFor="kind">Type</label><select id="kind" name="kind" defaultValue={operation?.kind ?? "expense"}><option value="expense">Dépense</option><option value="income">Revenu</option></select></div>
          <div className="form-field"><label htmlFor="category">Catégorie</label><select id="category" name="category" defaultValue={operation?.category ?? "Services"}><option>Services</option><option>Revenu</option><option>Logement</option><option>Achats</option><option>Transport</option><option>Autre</option></select></div>
        </div>}
        {formSection === "factures" && <div className="form-grid">
          <Field label="Nom du client" name="client" placeholder="Ex. Atelier Atlas" defaultValue={invoice?.client} required full />
          <Field label="Montant TTC (MAD)" name="amount" type="number" placeholder="0" defaultValue={invoice ? String(invoice.amount) : undefined} required min="1" />
          <Field label="Échéance" name="due" type="date" defaultValue={invoice ? dateInputValue(invoice.due) : undefined} required />
          {invoice ? <div className="form-field"><label htmlFor="invoice-status">Statut</label><select id="invoice-status" name="status" defaultValue={invoice.status}><option>En attente</option><option>Payée</option><option>En retard</option></select></div> : null}
        </div>}
        {formSection === "planning" && <div className="form-grid">
          <Field label="Titre de la tâche" name="title" placeholder="Ex. Préparer un devis" defaultValue={task?.title} required full />
          <Field label="Date" name="date" type="date" defaultValue={task ? dateInputValue(task.date) : today} required />
          <Field label="Heure" name="time" type="time" defaultValue={task?.time ?? "09:00"} required />
        </div>}
        {formSection === "rendez-vous" && <div className="form-grid">
          <Field label="Objet du rendez-vous" name="title" placeholder="Ex. Point projet" defaultValue={appointment?.title} required full />
          <Field label="Avec" name="person" placeholder="Nom de la personne" defaultValue={appointment?.person} required />
          <Field label="Lieu" name="place" placeholder="Adresse ou visioconférence" defaultValue={appointment?.place} required />
          <Field label="Date" name="date" type="date" defaultValue={appointment ? dateInputValue(appointment.date) : today} required />
          <Field label="Heure" name="time" type="time" defaultValue={appointment?.time ?? "10:00"} required />
        </div>}
        <div className="form-actions"><button type="button" className="secondary-button" onClick={onClose}>Annuler</button><button type="submit" className="primary-button">{record ? <Check size={14} /> : <Plus size={14} />}{record ? "Enregistrer les modifications" : "Enregistrer"}</button></div>
      </form>
    </section>
  </div>;
}

function Field({ label, name, placeholder, type = "text", required = false, min, defaultValue, full = false }: { label: string; name: string; placeholder?: string; type?: string; required?: boolean; min?: string; defaultValue?: string; full?: boolean }) {
  return <div className={`form-field ${full ? "full" : ""}`}><label htmlFor={name}>{label}</label><input id={name} name={name} type={type} placeholder={placeholder} required={required} min={min} defaultValue={defaultValue} /></div>;
}

function QuickGuideModal({ onClose }: { onClose: () => void }) {
  const guideItems = [
    { href: "/", title: "Accueil", description: "Consultez vos chiffres et les prochains rendez-vous.", icon: LayoutDashboard },
    { href: "/argent", title: "Argent", description: "Ajoutez et modifiez vos revenus et dépenses.", icon: Wallet },
    { href: "/factures", title: "Factures", description: "Créez des factures et suivez leur paiement.", icon: FileText },
    { href: "/planning", title: "Planning et temps", description: "Organisez vos tâches et vos créneaux de la semaine.", icon: CheckSquare },
    { href: "/rendez-vous", title: "Rendez-vous", description: "Gérez vos rendez-vous et leurs informations.", icon: CalendarDays },
    { href: "/mon-profil", title: "Mon profil", description: "Mettez à jour vos coordonnées et votre photo.", icon: UserRound },
  ];

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="modal guide-modal" role="dialog" aria-modal="true" aria-labelledby="guide-heading">
      <div className="modal-title">
        <div><p className="eyebrow">GUIDE DE DÉMARRAGE</p><h2 id="guide-heading">Bien démarrer avec Quotidien</h2><p>Choisissez une rubrique pour ouvrir directement votre espace.</p></div>
        <button type="button" className="close-button" onClick={onClose} aria-label="Fermer"><X size={18} /></button>
      </div>
      <nav className="agenda-list guide-list" aria-label="Rubriques du guide">
        {guideItems.map(({ href, title, description, icon: Icon }) => <Link className="agenda-item panel guide-link" href={href} key={href} onClick={onClose}>
          <span className="stat-icon"><Icon size={17} /></span>
          <span className="agenda-details"><strong>{title}</strong><span>{description}</span></span>
          <ChevronRight size={16} aria-hidden="true" />
        </Link>)}
      </nav>
    </section>
  </div>;
}
