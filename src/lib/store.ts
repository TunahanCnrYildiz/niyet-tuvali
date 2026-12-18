// Canvas persistence. Supabase in production; a localStorage store for local runs and end-to-end tests.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Widget } from "../shared/schema";

export type CanvasItem = { id: string; spec: Widget; x: number; y: number; w: number; h: number };
export type Box = Pick<CanvasItem, "x" | "y" | "w" | "h">;
export type User = { id: string; label: string };

export interface Store {
  readonly mode: "supabase" | "local";
  currentUser(): Promise<User | null>;
  signIn(email: string, password: string): Promise<User>;
  signUp(email: string, password: string): Promise<User | "check-email">;
  signOut(): Promise<void>;
  list(): Promise<CanvasItem[]>;
  insert(spec: Widget, box: Box): Promise<CanvasItem>;
  update(id: string, patch: Partial<Omit<CanvasItem, "id">>): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Rows whose spec no longer validates are skipped instead of breaking the whole canvas. */
function toItem(row: { id: string; spec: unknown; x: number; y: number; w: number; h: number }): CanvasItem | null {
  const spec = Widget.safeParse(row.spec);
  return spec.success ? { id: row.id, spec: spec.data, x: row.x, y: row.y, w: row.w, h: row.h } : null;
}

const AUTH_MESSAGES: Record<string, string> = {
  invalid_credentials: "E-posta ya da şifre yanlış.",
  user_already_exists: "Bu e-postayla zaten bir hesap var. Giriş yap.",
  weak_password: "Şifre en az 6 karakter olmalı.",
  email_not_confirmed: "E-postanı henüz doğrulamadın. Gelen kutuna bak.",
  over_email_send_rate_limit: "Çok fazla deneme yapıldı. Birkaç dakika sonra tekrar dene.",
};

function authError(err: { code?: string; message: string }): Error {
  return new Error((err.code && AUTH_MESSAGES[err.code]) || "Giriş yapılamadı. Bilgilerini kontrol edip tekrar dene.");
}

class SupabaseStore implements Store {
  readonly mode = "supabase" as const;
  private db: SupabaseClient;
  constructor(url: string, anonKey: string) {
    this.db = createClient(url, anonKey);
  }
  async currentUser() {
    const { data } = await this.db.auth.getSession();
    const u = data.session?.user;
    return u ? { id: u.id, label: u.email ?? "kullanıcı" } : null;
  }
  async signIn(email: string, password: string) {
    const { data, error } = await this.db.auth.signInWithPassword({ email, password });
    if (error || !data.user) throw authError(error ?? { message: "no user" });
    return { id: data.user.id, label: data.user.email ?? email };
  }
  async signUp(email: string, password: string) {
    const { data, error } = await this.db.auth.signUp({ email, password });
    if (error) throw authError(error);
    if (!data.session || !data.user) return "check-email" as const;
    return { id: data.user.id, label: data.user.email ?? email };
  }
  async signOut() {
    await this.db.auth.signOut();
  }
  async list() {
    const { data, error } = await this.db.from("widgets").select("id, spec, x, y, w, h").order("created_at");
    if (error) throw new Error("Tuval yüklenemedi.");
    return (data ?? []).map(toItem).filter((i): i is CanvasItem => i !== null);
  }
  async insert(spec: Widget, box: Box) {
    const { data, error } = await this.db.from("widgets").insert({ spec, ...box }).select("id, spec, x, y, w, h").single();
    if (error || !data) throw new Error("Kutu kaydedilemedi.");
    return toItem(data)!;
  }
  async update(id: string, patch: Partial<Omit<CanvasItem, "id">>) {
    const { error } = await this.db.from("widgets").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) throw new Error("Değişiklik kaydedilemedi.");
  }
  async remove(id: string) {
    const { error } = await this.db.from("widgets").delete().eq("id", id);
    if (error) throw new Error("Kutu silinemedi.");
  }
}

/** Username-only session kept in localStorage. Each username gets its own canvas key. */
class LocalStore implements Store {
  readonly mode = "local" as const;
  private user: User | null = null;
  private key = () => `niyet-tuvali:canvas:${this.user?.id}`;
  private read = (): CanvasItem[] => {
    try {
      const rows = JSON.parse(localStorage.getItem(this.key()) ?? "[]");
      return Array.isArray(rows) ? rows.map(toItem).filter((i): i is CanvasItem => i !== null) : [];
    } catch {
      return [];
    }
  };
  private write = (items: CanvasItem[]) => localStorage.setItem(this.key(), JSON.stringify(items));

  async currentUser() {
    const name = localStorage.getItem("niyet-tuvali:user");
    this.user = name ? { id: name, label: name } : null;
    return this.user;
  }
  async signIn(name: string) {
    const clean = name.trim().toLocaleLowerCase("tr-TR");
    if (!/^[\p{L}0-9._-]{2,30}$/u.test(clean)) throw new Error("Kullanıcı adı 2–30 harf, rakam, nokta ya da tire olmalı.");
    localStorage.setItem("niyet-tuvali:user", clean);
    this.user = { id: clean, label: clean };
    return this.user;
  }
  async signUp(name: string) {
    return this.signIn(name);
  }
  async signOut() {
    localStorage.removeItem("niyet-tuvali:user");
    this.user = null;
  }
  async list() {
    return this.read();
  }
  async insert(spec: Widget, box: Box) {
    const item = { id: crypto.randomUUID(), spec, ...box };
    this.write([...this.read(), item]);
    return item;
  }
  async update(id: string, patch: Partial<Omit<CanvasItem, "id">>) {
    this.write(this.read().map((i) => (i.id === id ? { ...i, ...patch } : i)));
  }
  async remove(id: string) {
    this.write(this.read().filter((i) => i.id !== id));
  }
}

export function createStore(): Store {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (import.meta.env.VITE_STORE !== "local" && url && key) return new SupabaseStore(url, key);
  return new LocalStore();
}
