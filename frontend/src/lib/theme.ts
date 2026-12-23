import { useSyncExternalStore } from "react";

const KEY = "arena180:theme";
type Theme = "light" | "dark";
const listeners = new Set<() => void>();

function read(): Theme {
  return localStorage.getItem(KEY) === "dark" ? "dark" : "light";
}

export function applyStoredTheme() {
  document.documentElement.classList.toggle("dark", read() === "dark");
}

function setTheme(theme: Theme) {
  localStorage.setItem(KEY, theme);
  applyStoredTheme();
  listeners.forEach((l) => l());
}

/** Light or dark theme for the admin panel, shared by every component and kept per device. */
export function useTheme() {
  const theme = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
  );
  return { theme, toggle: () => setTheme(theme === "dark" ? "light" : "dark") };
}
