import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, Sun, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { initials, ROLE_LABELS } from "../lib/format";
import { useTheme } from "../lib/theme";
import { CommandPalette } from "./CommandPalette";
import { BillingBanner } from "./Billing";
import { visibleNavGroups } from "./navigation";

const COLLAPSE_KEY = "arena180:sidebar-collapsed";

function Sidebar({ collapsed, onToggle, onNavigate }: { collapsed: boolean; onToggle?: () => void; onNavigate?: () => void }) {
  const { user, logout, can } = useAuth();
  return (
    <div className="flex h-full flex-col gap-6 bg-navy px-3 py-5 text-[#C9D3E3]">
      <div className={`flex items-center ${collapsed ? "justify-center" : "justify-between px-2"}`}>
        {!collapsed && (
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2F6BFF] text-[13px] font-extrabold tracking-tight text-white">180</span>
            <span className="text-[17px] font-bold tracking-tight text-white">Arena180</span>
          </div>
        )}
        {onToggle && (
          <button
            onClick={onToggle}
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#8FA0BA] hover:bg-navy-700 hover:text-white"
          >
            {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-5 overflow-y-auto no-scrollbar">
        {visibleNavGroups(can).map((group) => (
          <nav key={group.label} aria-label={group.label} className="flex flex-col gap-0.5">
            {!collapsed && (
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8293AD]">{group.label}</p>
            )}
            {group.items.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={onNavigate}
                title={collapsed ? label : undefined}
                className={({ isActive }) =>
                  `relative flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                    collapsed ? "justify-center" : ""
                  } ${isActive ? "bg-navy-700 font-semibold text-white" : "hover:bg-navy-800 hover:text-white"}`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && <span className="absolute inset-y-2 left-0 w-[3px] rounded bg-brand-ring" />}
                    <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
                    {collapsed ? <span className="sr-only">{label}</span> : <span className="truncate">{label}</span>}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        ))}
      </div>

      <div className={`flex items-center gap-2.5 border-t border-navy-line pt-4 ${collapsed ? "flex-col" : "px-1"}`}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy-600 text-[13px] font-semibold text-white">
          {initials(user?.name ?? "")}
        </span>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-white">{user?.name}</p>
            <p className="truncate text-xs text-[#8FA0BA]">{ROLE_LABELS[user?.role ?? ""] ?? ""}</p>
          </div>
        )}
        <button
          onClick={logout}
          aria-label="Sair"
          title="Sair"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#8FA0BA] hover:bg-navy-700 hover:text-white"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function Layout() {
  const { quadra } = useAuth();
  const { theme, toggle } = useTheme();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "1");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0"), [collapsed]);
  useEffect(() => setDrawerOpen(false), [location.pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const isMac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform);

  return (
    <div className="flex min-h-screen">
      <aside className={`sticky top-0 hidden h-screen shrink-0 transition-[width] duration-200 lg:block ${collapsed ? "w-[72px]" : "w-[244px]"}`}>
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      </aside>

      {drawerOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-navy/50" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-[264px] max-w-[85vw]">
            <Sidebar collapsed={false} onNavigate={() => setDrawerOpen(false)} />
            <button
              onClick={() => setDrawerOpen(false)}
              aria-label="Fechar menu"
              className="absolute -right-11 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-surface-raised text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-surface-raised/95 px-4 py-3 backdrop-blur sm:px-8">
          <button
            onClick={() => setDrawerOpen(true)}
            aria-label="Abrir menu"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-line-strong text-ink-soft lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>

          <button
            onClick={() => setPaletteOpen(true)}
            className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-lg border border-line-strong bg-surface-sunken px-3 text-left text-sm text-ink-muted hover:border-ink-faint sm:max-w-md"
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden />
            <span className="truncate">Buscar reserva, cliente ou tela</span>
            <kbd className="ml-auto hidden rounded border border-line-strong bg-surface-raised px-1.5 text-[11px] font-medium sm:inline">
              {isMac ? "⌘" : "Ctrl"} K
            </kbd>
          </button>

          <div className="ml-auto flex items-center gap-2">
            <span className="hidden items-center gap-2 rounded-lg border border-line-strong px-3 py-2 text-sm md:flex">
              <span className="flex h-[22px] w-[22px] items-center justify-center rounded-[5px] bg-brand-soft text-[11px] font-bold text-brand">
                {initials(quadra?.name ?? "")}
              </span>
              <span className="max-w-[200px] truncate font-semibold">{quadra?.name}</span>
            </span>
            <button
              onClick={toggle}
              aria-label={theme === "dark" ? "Usar tema claro" : "Usar tema escuro"}
              title={theme === "dark" ? "Tema claro" : "Tema escuro"}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-line-strong text-ink-soft hover:bg-surface-sunken"
            >
              {theme === "dark" ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1240px] px-4 pb-16 pt-6 sm:px-8 sm:pt-7">
          <BillingBanner />
          <Outlet />
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
