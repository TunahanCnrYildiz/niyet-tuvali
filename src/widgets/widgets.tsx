// Renderers for the widget catalog. The model only fills in data; all markup lives here.
import { Component, useEffect, useState, type ReactNode } from "react";
import type { Widget } from "../shared/schema";

type Of<T extends Widget["type"]> = Extract<Widget, { type: T }>;

export function useNow(intervalMs: number): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

function Note({ w }: { w: Of<"note"> }) {
  return <p className="note-text">{w.text}</p>;
}

function Todo({ w, onChange }: { w: Of<"todo">; onChange?: (next: Widget) => void }) {
  const done = w.items.filter((i) => i.done).length;
  return (
    <div className="todo">
      <ul>
        {w.items.map((item, idx) => (
          <li key={idx} className={item.done ? "done" : ""}>
            <label>
              <input
                type="checkbox"
                checked={item.done}
                disabled={!onChange}
                onChange={() =>
                  onChange?.({ ...w, items: w.items.map((it, j) => (j === idx ? { ...it, done: !it.done } : it)) })
                }
              />
              <span>{item.text}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="muted small">
        {done}/{w.items.length} tamamlandı
      </div>
    </div>
  );
}

function Countdown({ w }: { w: Of<"countdown"> }) {
  const now = useNow(1000);
  const target = new Date(w.target);
  const left = Math.max(0, target.getTime() - now.getTime());
  const d = Math.floor(left / 86_400_000);
  const h = Math.floor((left % 86_400_000) / 3_600_000);
  const m = Math.floor((left % 3_600_000) / 60_000);
  const s = Math.floor((left % 60_000) / 1000);
  const start = w.start ? new Date(w.start).getTime() : null;
  const progress = start !== null ? Math.min(1, Math.max(0, (now.getTime() - start) / (target.getTime() - start))) : null;
  const dateLabel = target.toLocaleString("tr-TR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="countdown">
      {left === 0 ? (
        <div className="big">Zaman geldi</div>
      ) : (
        <div className="big">
          <span>{d}</span>
          <small>gün</small> <span>{h}</span>
          <small>sa</small> <span>{m}</span>
          <small>dk</small> <span>{s}</span>
          <small>sn</small>
        </div>
      )}
      <div className="muted small">{dateLabel}</div>
      {w.showProgress && progress !== null && (
        <div className="progress" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div style={{ width: `${progress * 100}%` }} />
          <span>%{Math.round(progress * 100)}</span>
        </div>
      )}
    </div>
  );
}

function Clock({ w }: { w: Of<"clock"> }) {
  const now = useNow(w.showSeconds ? 1000 : 10_000);
  const time = new Intl.DateTimeFormat("tr-TR", {
    timeZone: w.timezone,
    hour: "2-digit",
    minute: "2-digit",
    second: w.showSeconds ? "2-digit" : undefined,
  }).format(now);
  const date = new Intl.DateTimeFormat("tr-TR", { timeZone: w.timezone, weekday: "long", day: "numeric", month: "long" }).format(now);
  return (
    <div className="clock">
      <div className="big">{time}</div>
      <div className="muted small">
        {date} · {w.timezone.split("/").pop()?.replace(/_/g, " ")}
      </div>
    </div>
  );
}

function Links({ w }: { w: Of<"link"> }) {
  return (
    <ul className="links">
      {w.links.map((l, i) => (
        <li key={i}>
          <a href={l.url} target="_blank" rel="noopener noreferrer">
            {l.label}
          </a>
          <span className="muted small">{new URL(l.url).hostname}</span>
        </li>
      ))}
    </ul>
  );
}

const WEATHER_CODES: [number[], string, string][] = [
  [[0], "Açık", "☀️"],
  [[1, 2], "Az bulutlu", "🌤️"],
  [[3], "Kapalı", "☁️"],
  [[45, 48], "Sisli", "🌫️"],
  [[51, 53, 55, 56, 57], "Çisenti", "🌦️"],
  [[61, 63, 65, 66, 67, 80, 81, 82], "Yağmurlu", "🌧️"],
  [[71, 73, 75, 77, 85, 86], "Karlı", "🌨️"],
  [[95, 96, 99], "Fırtına", "⛈️"],
];

type WeatherData = { place: string; temp: number; code: number; max: number; min: number };

async function fetchWeather(city: string): Promise<WeatherData> {
  const cacheKey = `niyet-tuvali:weather:${city.toLocaleLowerCase("tr-TR")}`;
  const cached = sessionStorage.getItem(cacheKey);
  if (cached) {
    const { at, data } = JSON.parse(cached) as { at: number; data: WeatherData };
    if (Date.now() - at < 10 * 60_000) return data;
  }
  const geo = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=tr&name=${encodeURIComponent(city)}`);
  const place = ((await geo.json()) as { results?: { name: string; latitude: number; longitude: number; country?: string }[] }).results?.[0];
  if (!place) throw new Error(`"${city}" bulunamadı.`);
  const fc = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto`,
  );
  const f = (await fc.json()) as {
    current: { temperature_2m: number; weather_code: number };
    daily: { temperature_2m_max: number[]; temperature_2m_min: number[] };
  };
  const data = {
    place: place.country ? `${place.name}, ${place.country}` : place.name,
    temp: Math.round(f.current.temperature_2m),
    code: f.current.weather_code,
    max: Math.round(f.daily.temperature_2m_max[0]),
    min: Math.round(f.daily.temperature_2m_min[0]),
  };
  sessionStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), data }));
  return data;
}

function Weather({ w }: { w: Of<"weather"> }) {
  const [state, setState] = useState<{ data?: WeatherData; error?: string }>({});
  useEffect(() => {
    let alive = true;
    setState({});
    fetchWeather(w.city)
      .then((data) => alive && setState({ data }))
      .catch((e) => alive && setState({ error: e instanceof Error && e.message.includes("bulunamadı") ? e.message : "Hava durumu alınamadı." }));
    return () => {
      alive = false;
    };
  }, [w.city]);
  if (state.error) return <p className="muted">{state.error}</p>;
  if (!state.data) return <p className="muted">Yükleniyor…</p>;
  const [, label, icon] = WEATHER_CODES.find(([codes]) => codes.includes(state.data!.code)) ?? [[], "—", "🌡️"];
  return (
    <div className="weather">
      <div className="big">
        <span aria-hidden>{icon}</span> {state.data.temp}°
      </div>
      <div>{label}</div>
      <div className="muted small">
        {state.data.place} · en yüksek {state.data.max}° / en düşük {state.data.min}°
      </div>
    </div>
  );
}

function Chart({ w }: { w: Of<"chart"> }) {
  const W = 300;
  const H = 150;
  const pad = 22;
  const max = Math.max(...w.values, 0);
  const min = Math.min(...w.values, 0);
  const span = max - min || 1;
  const y = (v: number) => H - pad - ((v - min) / span) * (H - pad * 2);
  const step = (W - pad * 2) / w.values.length;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={w.title}>
      <line x1={pad} x2={W - pad} y1={y(0)} y2={y(0)} className="axis" />
      {w.kind === "bar"
        ? w.values.map((v, i) => (
            <rect key={i} x={pad + i * step + step * 0.15} width={step * 0.7} y={Math.min(y(v), y(0))} height={Math.abs(y(v) - y(0))} rx={2}>
              <title>{`${w.labels[i]}: ${v}`}</title>
            </rect>
          ))
        : (
          <polyline fill="none" points={w.values.map((v, i) => `${pad + i * step + step / 2},${y(v)}`).join(" ")} />
        )}
      {w.labels.map((l, i) => (
        <text key={i} x={pad + i * step + step / 2} y={H - 6} textAnchor="middle">
          {l}
        </text>
      ))}
    </svg>
  );
}

export function WidgetBody({ widget, onChange }: { widget: Widget; onChange?: (next: Widget) => void }) {
  switch (widget.type) {
    case "note":
      return <Note w={widget} />;
    case "todo":
      return <Todo w={widget} onChange={onChange} />;
    case "countdown":
      return <Countdown w={widget} />;
    case "clock":
      return <Clock w={widget} />;
    case "link":
      return <Links w={widget} />;
    case "weather":
      return <Weather w={widget} />;
    case "chart":
      return <Chart w={widget} />;
  }
}

/** One broken widget must not take the canvas down (Z9). */
export class WidgetBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <p className="muted">Bu kutu çizilemedi. İyileştir ya da sil.</p> : this.props.children;
  }
}

export const TYPE_LABEL: Record<Widget["type"], string> = {
  note: "Not",
  todo: "Yapılacaklar",
  countdown: "Geri sayım",
  clock: "Saat",
  link: "Bağlantılar",
  weather: "Hava durumu",
  chart: "Grafik",
};
