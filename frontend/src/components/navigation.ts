import { CalendarCheck, Cog, LayoutGrid, LucideIcon, Package, ReceiptText, SquareDashedBottom, History } from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  keywords?: string;
}

// Only modules that exist today. New modules are added here as they ship.
export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Operação",
    items: [
      { to: "/", label: "Painel", icon: LayoutGrid, end: true, keywords: "inicio dashboard faturamento" },
      { to: "/reservas", label: "Reservas", icon: CalendarCheck, keywords: "agenda horarios" },
      { to: "/rachas/nova", label: "Nova racha", icon: ReceiptText, keywords: "comanda conta rateio" },
      { to: "/rachas", label: "Histórico de rachas", icon: History, end: true, keywords: "comandas" },
    ],
  },
  {
    label: "Cadastros",
    items: [
      { to: "/quadras", label: "Quadras", icon: SquareDashedBottom, keywords: "horarios bloqueios mensalistas preco" },
      { to: "/produtos", label: "Produtos", icon: Package, keywords: "bar estoque" },
    ],
  },
  {
    label: "Sistema",
    items: [{ to: "/configuracoes", label: "Configurações", icon: Cog, keywords: "link agendamento arena tema" }],
  },
];
