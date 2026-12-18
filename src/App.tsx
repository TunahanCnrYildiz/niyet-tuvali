import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import GridLayout, { useContainerWidth, type Layout } from "react-grid-layout";
import { getCompactor } from "react-grid-layout/core";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import { DEFAULT_SIZE, type Source, type Widget } from "./shared/schema";
import { createStore, type CanvasItem, type User } from "./lib/store";
import { requestWidget } from "./lib/api";
import { COLS, findSpot } from "./lib/place";
import { TYPE_LABEL, WidgetBody, WidgetBoundary } from "./widgets/widgets";

const store = createStore();
const PREVIEW = "__preview";
// No vertical compaction: a box stays exactly where it is dropped, and cannot be dropped onto another box.
const compactor = getCompactor(null, false, true);
const NARROW_PX = 720;

type Pending = { widget: Widget; source: Source; targetId: string | null };

const EXAMPLES = [
  "Final sınavıma geri sayım koy, 15 Ocak 09:00",
  "Bugünkü yapılacaklarım: market, spor, rapor",
  "İstanbul hava durumu",
  "Tokyo saati",
];

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => {
    store.currentUser().then(setUser, () => setUser(null));
  }, []);
  if (user === undefined) return <div className="splash">Yükleniyor…</div>;
  if (!user) return <Login onDone={setUser} />;
  return (
    <CanvasPage
      user={user}
      onSignOut={async () => {
        await store.signOut();
        setUser(null);
      }}
    />
  );
}

function Login({ onDone }: { onDone: (u: User) => void }) {
  const local = store.mode === "local";
  const [tab, setTab] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const out = tab === "in" || local ? await store.signIn(email, password) : await store.signUp(email, password);
      if (out === "check-email") setMsg("Hesap açıldı. E-postandaki bağlantıyla doğrula, sonra giriş yap.");
      else onDone(out);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Giriş yapılamadı.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <form onSubmit={submit} className="login-card">
        <h1>Niyet Tuvali</h1>
        <p className="muted">Boş bir tuval. Ne görmek istediğini yaz, sayfan seninle şekillensin.</p>
        {!local && (
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === "in"} onClick={() => setTab("in")}>
              Giriş yap
            </button>
            <button type="button" role="tab" aria-selected={tab === "up"} onClick={() => setTab("up")}>
              Hesap aç
            </button>
          </div>
        )}
        <label>
          {local ? "Kullanıcı adı" : "E-posta"}
          <input
            type={local ? "text" : "email"}
            autoComplete={local ? "username" : "email"}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        {!local && (
          <label>
            Şifre
            <input
              type="password"
              autoComplete={tab === "in" ? "current-password" : "new-password"}
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
        )}
        <button className="primary" disabled={busy}>
          {busy ? "Bekle…" : tab === "in" || local ? "Giriş yap" : "Hesap aç"}
        </button>
        {local && <p className="muted small">Yerel mod: tuval bu tarayıcıda saklanır.</p>}
        {msg && <p className="error">{msg}</p>}
      </form>
    </main>
  );
}

function CanvasPage({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const [items, setItems] = useState<CanvasItem[] | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [intent, setIntent] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { width, containerRef, mounted } = useContainerWidth();

  useEffect(() => {
    store.list().then(setItems, (e) => {
      setItems([]);
      setNotice({ kind: "error", text: e instanceof Error ? e.message : "Tuval yüklenemedi." });
    });
  }, []);

  const editingItem = items?.find((i) => i.id === editing) ?? null;

  // The preview is a little larger than the saved box, to leave room for the "Saklayayım mı?" bar.
  const previewBox = useMemo(() => {
    if (!pending || !items) return null;
    const size = { w: pending.widget.w ?? DEFAULT_SIZE[pending.widget.type].w, h: pending.widget.h ?? DEFAULT_SIZE[pending.widget.type].h };
    const spot = findSpot(items, Math.max(size.w, 4), size.h + 2);
    return { spot, saved: { x: spot.x, y: spot.y, ...size } };
  }, [pending, items]);

  // Narrow screens (phones) get one full-width column in reading order. It is only a view:
  // dragging and resizing are off there, so the saved desktop layout is never changed by it.
  const narrow = width > 0 && width < NARROW_PX;

  const layout: Layout = useMemo(() => {
    if (narrow) {
      const l: Layout[number][] = [];
      let y = 0;
      if (previewBox) {
        const h = previewBox.spot.h;
        l.push({ i: PREVIEW, x: 0, y, w: COLS, h, static: true });
        y += h;
      }
      const ordered = [...(items ?? [])].sort((a, b) => a.y - b.y || a.x - b.x);
      for (const i of ordered) {
        const h = Math.max(i.h, 3);
        l.push({ i: i.id, x: 0, y, w: COLS, h, static: true });
        y += h;
      }
      return l;
    }
    const l = (items ?? []).map((i) => ({ i: i.id, x: i.x, y: i.y, w: i.w, h: i.h, minW: 2, minH: 2 }));
    if (previewBox) l.push({ i: PREVIEW, ...previewBox.spot, minW: 2, minH: 2, static: true } as (typeof l)[number]);
    return l;
  }, [items, previewBox, narrow]);

  async function ask(e?: FormEvent) {
    e?.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice(null);
    const res = await requestWidget(intent, editingItem?.spec ?? null);
    setBusy(false);
    if (!res.ok) {
      setNotice({ kind: "error", text: res.message });
      return;
    }
    setPending({ widget: res.widget, source: res.source, targetId: editingItem?.id ?? null });
    if (res.source === "kural") setNotice({ kind: "info", text: "Yapay zekâya ulaşılamadı; kurallarla basit bir kutu önerdim." });
  }

  async function keep() {
    if (!pending || !items) return;
    try {
      if (pending.targetId) {
        await store.update(pending.targetId, { spec: pending.widget });
        setItems(items.map((i) => (i.id === pending.targetId ? { ...i, spec: pending.widget } : i)));
      } else if (previewBox) {
        const saved = await store.insert(pending.widget, previewBox.saved);
        setItems([...items, saved]);
      }
      setPending(null);
      setEditing(null);
      setIntent("");
      setNotice(null);
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Kaydedilemedi." });
    }
  }

  function discard() {
    setPending(null);
    setNotice({ kind: "info", text: "Önizleme silindi, tuvale bir şey eklenmedi." });
  }

  async function persistLayout(next: Layout) {
    if (!items) return;
    const changed = items.filter((i) => {
      const l = next.find((n) => n.i === i.id);
      return l && (l.x !== i.x || l.y !== i.y || l.w !== i.w || l.h !== i.h);
    });
    if (!changed.length) return;
    const updated = items.map((i) => {
      const l = next.find((n) => n.i === i.id);
      return l ? { ...i, x: l.x, y: l.y, w: l.w, h: l.h } : i;
    });
    setItems(updated);
    try {
      await Promise.all(changed.map((i) => updated.find((u) => u.id === i.id)!).map((u) => store.update(u.id, { x: u.x, y: u.y, w: u.w, h: u.h })));
    } catch {
      setNotice({ kind: "error", text: "Yeni konum kaydedilemedi; sayfa yenilenirse eski yerine döner." });
    }
  }

  async function changeSpec(id: string, spec: Widget) {
    if (!items) return;
    setItems(items.map((i) => (i.id === id ? { ...i, spec } : i)));
    try {
      await store.update(id, { spec });
    } catch {
      setNotice({ kind: "error", text: "Değişiklik kaydedilemedi." });
    }
  }

  async function remove(id: string) {
    if (!items) return;
    try {
      await store.remove(id);
      setItems(items.filter((i) => i.id !== id));
      if (editing === id) setEditing(null);
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Silinemedi." });
    }
    setConfirmDelete(null);
  }

  function startEdit(id: string) {
    setEditing(id);
    setPending(null);
    inputRef.current?.focus();
  }

  return (
    <div className="page">
      <header className="topbar">
        <strong>Niyet Tuvali</strong>
        <span className="muted small">
          {user.label}
          {store.mode === "local" && " · yerel mod"}
        </span>
        <button className="ghost" onClick={onSignOut}>
          Çıkış
        </button>
      </header>

      <main className="canvas" ref={containerRef} data-testid="canvas">
        {items && items.length === 0 && !pending && (
          <div className="empty">
            <p>Tuvalin boş.</p>
            <p className="muted">Ne görmek istediğini aşağıya yaz. Örneğin:</p>
            <div className="chips">
              {EXAMPLES.map((ex) => (
                <button key={ex} className="chip" onClick={() => (setIntent(ex), inputRef.current?.focus())}>
                  {ex}
                </button>
              ))}
            </div>
          </div>
        )}
        {mounted && items && (
          <GridLayout
            width={width}
            layout={layout}
            gridConfig={{ cols: COLS, rowHeight: 40, margin: [12, 12] }}
            dragConfig={{ enabled: !narrow, handle: ".box-head", cancel: "button" }}
            resizeConfig={{ enabled: !narrow }}
            compactor={compactor}
            onDragStop={(l) => !narrow && persistLayout(l)}
            onResizeStop={(l) => !narrow && persistLayout(l)}
          >
            {items.map((item) => (
              <section
                key={item.id}
                className={`box accent-${item.spec.accent}${editing === item.id ? " editing" : ""}`}
                aria-label={item.spec.title}
              >
                <div className="box-head" title={narrow ? undefined : "Taşımak için sürükle"}>
                  <h2>{item.spec.title}</h2>
                  <div className="box-actions">
                    {confirmDelete === item.id ? (
                      <>
                        <button className="danger" onClick={() => remove(item.id)} aria-label={`${item.spec.title} kutusunu silmeyi onayla`}>
                          Sil
                        </button>
                        <button onClick={() => setConfirmDelete(null)}>Vazgeç</button>
                      </>
                    ) : (
                      <>
                        <button onClick={() => startEdit(item.id)} aria-label={`${item.spec.title} kutusunu iyileştir`}>
                          İyileştir
                        </button>
                        <button onClick={() => setConfirmDelete(item.id)} aria-label={`${item.spec.title} kutusunu sil`}>
                          Sil
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div className="box-body">
                  <WidgetBoundary key={JSON.stringify(item.spec)}>
                    <WidgetBody widget={item.spec} onChange={(next) => changeSpec(item.id, next)} />
                  </WidgetBoundary>
                </div>
              </section>
            ))}
            {pending && previewBox && (
              <section key={PREVIEW} className={`box preview accent-${pending.widget.accent}`} data-testid="preview">
                <div className="box-head">
                  <h2>{pending.widget.title}</h2>
                  <span className="muted small">
                    {pending.targetId ? "yeni sürüm" : "önizleme"} · {TYPE_LABEL[pending.widget.type]}
                  </span>
                </div>
                <div className="box-body">
                  <WidgetBoundary key={JSON.stringify(pending.widget)}>
                    <WidgetBody widget={pending.widget} />
                  </WidgetBoundary>
                </div>
                <div className="confirm">
                  <span>{pending.targetId ? "Bu sürümle değiştireyim mi?" : "Saklayayım mı?"}</span>
                  <button className="primary" onClick={keep}>
                    Evet
                  </button>
                  <button onClick={discard}>Hayır</button>
                </div>
              </section>
            )}
          </GridLayout>
        )}
      </main>

      <footer className="intent-bar">
        {notice && (
          <div className={`notice ${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"}>
            {notice.text}
            <button className="ghost" aria-label="Kapat" onClick={() => setNotice(null)}>
              ×
            </button>
          </div>
        )}
        {editingItem && (
          <div className="editing-chip">
            “{editingItem.spec.title}” kutusunu iyileştiriyorsun
            <button className="ghost" aria-label="İyileştirmeyi bırak" onClick={() => setEditing(null)}>
              ×
            </button>
          </div>
        )}
        <form onSubmit={ask}>
          <input
            ref={inputRef}
            value={intent}
            onChange={(e) => setIntent(e.target.value)}
            maxLength={300}
            placeholder={editingItem ? "Nasıl iyileşsin? Örn: ilerleme çubuğu ekle" : "Ne görmek istiyorsun?"}
            aria-label="Niyetin"
          />
          <MicButton onText={(t) => setIntent(t)} />
          <button className="primary" disabled={busy || !intent.trim()}>
            {busy ? "Düşünüyorum…" : editingItem ? "İyileştir" : "Oluştur"}
          </button>
        </form>
      </footer>
    </div>
  );
}

type SpeechCtor = new () => {
  lang: string;
  interimResults: boolean;
  onresult: (e: { results: { 0: { transcript: string } }[] }) => void;
  onend: () => void;
  onerror: () => void;
  start: () => void;
};

/** Optional voice input through the Web Speech API; hidden where the browser lacks it. */
function MicButton({ onText }: { onText: (t: string) => void }) {
  const [listening, setListening] = useState(false);
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) return null;
  return (
    <button
      type="button"
      className={listening ? "mic on" : "mic"}
      aria-label="Sesle söyle"
      onClick={() => {
        const rec = new Ctor();
        rec.lang = "tr-TR";
        rec.interimResults = false;
        rec.onresult = (e) => onText(Array.from(e.results).map((r) => r[0].transcript).join(" "));
        rec.onend = () => setListening(false);
        rec.onerror = () => setListening(false);
        setListening(true);
        rec.start();
      }}
    >
      {listening ? "Dinliyorum…" : "🎤"}
    </button>
  );
}
