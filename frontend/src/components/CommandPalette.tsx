import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { CalendarCheck, CornerDownLeft, Loader2, Search, UserRound } from "lucide-react";
import { api } from "../lib/api";
import { formatDate, formatPhone } from "../lib/format";
import { visibleNavGroups } from "./navigation";
import { useAuth } from "../context/AuthContext";

interface BookingHit {
  id: string;
  date: string;
  startTime: string;
  customerName: string;
  customerPhone: string;
  status: string;
  court: { name: string };
}

interface CustomerHit {
  id: string;
  name: string;
  phone: string | null;
  bookingsCount: number;
}

interface Item {
  key: string;
  label: string;
  hint?: string;
  icon: JSX.Element;
  run: () => void;
}

function normalize(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Ctrl+K: jump to any screen, or find a customer or booking by name or phone. */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { can } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<BookingHit[]>([]);
  const [people, setPeople] = useState<CustomerHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery("");
      setHits([]);
      setPeople([]);
      setActive(0);
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 2) {
      setHits([]);
      setPeople([]);
      return;
    }
    setLoading(true);
    const timer = window.setTimeout(() => {
      if (can("customers.manage")) {
        api
          .get<{ customers: CustomerHit[] }>("/clientes", { params: { q, limit: 5 } })
          .then((res) => setPeople(res.data.customers))
          .catch(() => setPeople([]));
      }
      api
        .get<BookingHit[]>("/reservas", { params: { q, limit: 8 } })
        .then((res) => setHits(res.data))
        .catch(() => setHits([]))
        .finally(() => setLoading(false));
    }, 200);
    return () => window.clearTimeout(timer);
  }, [query, open]);

  const items = useMemo<Item[]>(() => {
    const q = normalize(query.trim());
    const go = (to: string) => () => {
      navigate(to);
      onClose();
    };
    const screens = visibleNavGroups(can).flatMap((g) => g.items)
      .filter((item) => !q || normalize(`${item.label} ${item.keywords ?? ""}`).includes(q))
      .map<Item>((item) => ({
        key: `nav:${item.to}`,
        label: item.label,
        hint: "Tela",
        icon: <item.icon className="h-4 w-4" />,
        run: go(item.to),
      }));
    const bookings = hits.map<Item>((b) => ({
      key: `booking:${b.id}`,
      label: b.customerName,
      hint: `${b.court.name} · ${formatDate(b.date, { day: "2-digit", month: "2-digit" })} às ${b.startTime}${
        b.status === "CANCELADA" ? " · cancelada" : ""
      }`,
      icon: <CalendarCheck className="h-4 w-4" />,
      run: go(`/reservas?q=${encodeURIComponent(b.customerName)}`),
    }));
    const customers = people.map<Item>((c) => ({
      key: `customer:${c.id}`,
      label: c.name,
      hint: `Cliente${c.phone ? ` · ${formatPhone(c.phone)}` : ""} · ${c.bookingsCount} ${c.bookingsCount === 1 ? "reserva" : "reservas"}`,
      icon: <UserRound className="h-4 w-4" />,
      run: go(`/clientes?abrir=${c.id}`),
    }));
    return [...customers, ...bookings, ...screens];
  }, [query, hits, people, navigate, onClose, can]);

  useEffect(() => setActive(0), [items.length]);

  if (!open) return null;

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") onClose();
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, items.length - 1));
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    }
    if (e.key === "Enter") items[active]?.run();
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-navy/50 px-4 pt-[12vh]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Busca rápida"
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-2xl bg-surface-raised shadow-pop"
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          {loading ? <Loader2 className="h-4 w-4 animate-spin text-ink-muted" /> : <Search className="h-4 w-4 text-ink-muted" />}
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Nome ou telefone do cliente, ou nome de uma tela"
            aria-label="Buscar"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-results"
            aria-activedescendant={items[active] ? `palette-${active}` : undefined}
            className="h-14 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-faint focus-visible:shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
          />
          <kbd className="rounded border border-line-strong px-1.5 text-[11px] text-ink-muted">Esc</kbd>
        </div>
        <ul id="palette-results" role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
          {items.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-ink-muted">
              {query.trim().length >= 2 && !loading ? "Nada encontrado." : "Digite para buscar."}
            </li>
          )}
          {items.map((item, index) => (
            <li
              key={item.key}
              id={`palette-${index}`}
              role="option"
              aria-selected={index === active}
              onMouseEnter={() => setActive(index)}
              onClick={item.run}
              className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${
                index === active ? "bg-brand-soft text-ink" : "text-ink-soft"
              }`}
            >
              <span className="text-ink-muted">{item.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-ink">{item.label}</span>
                {item.hint && <span className="block truncate text-xs text-ink-muted">{item.hint}</span>}
              </span>
              {index === active && <CornerDownLeft className="h-3.5 w-3.5 text-ink-muted" />}
            </li>
          ))}
        </ul>
      </div>
    </div>,
    document.body,
  );
}
