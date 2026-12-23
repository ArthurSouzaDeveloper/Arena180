import { BarChart3, GraduationCap, Trophy, Beer, MessageCircle, Repeat, Wallet, CalendarDays, CalendarCheck, Cog, LayoutGrid, LucideIcon, Package, ReceiptText, SquareDashedBottom, History, Users } from "lucide-react";
import { Permission } from "../types";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  keywords?: string;
  /** Shown only to profiles with this permission. */
  permission?: Permission;
}

// Only modules that exist today. New modules are added here as they ship.
export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Operação",
    items: [
      { to: "/", label: "Painel", icon: LayoutGrid, end: true, keywords: "inicio dashboard faturamento" },
      { to: "/agenda", label: "Agenda", icon: CalendarDays, keywords: "dia horarios balcao nova reserva remarcar" },
      { to: "/reservas", label: "Reservas", icon: CalendarCheck, keywords: "lista historico busca cancelar" },
      { to: "/mensalistas", label: "Mensalistas", icon: Repeat, keywords: "horario fixo mensalidade semanal assinatura receber mes" },
      { to: "/turmas", label: "Aulas e turmas", icon: GraduationCap, keywords: "professor aluno presenca chamada pacote escolinha" },
      { to: "/torneios", label: "Torneios", icon: Trophy, keywords: "campeonato copa chaveamento tabela placar times" },
      { to: "/bar", label: "Bar e caixa", icon: Beer, keywords: "comanda caixa vender sangria fechar caixa", permission: "cash.operate" },
      { to: "/rachas/nova", label: "Nova racha", icon: ReceiptText, keywords: "comanda conta rateio" },
      { to: "/rachas", label: "Histórico de rachas", icon: History, end: true, keywords: "comandas" },
    ],
  },
  {
    label: "Gestão",
    items: [
      { to: "/financeiro", label: "Financeiro", icon: Wallet, keywords: "caixa despesas receitas pagamentos a receber saldo contas", permission: "finance.manage" },
      { to: "/relatorios", label: "Relatórios", icon: BarChart3, keywords: "ocupacao horarios cheios ranking clientes mais vendidos planilha", permission: "revenue.view" },
      { to: "/comunicacao", label: "Comunicação", icon: MessageCircle, keywords: "whatsapp lembrete cobranca mensagem sumidos", permission: "customers.manage" },
    ],
  },
  {
    label: "Cadastros",
    items: [
      { to: "/clientes", label: "Clientes", icon: Users, keywords: "jogadores contatos telefone lgpd", permission: "customers.manage" },
      { to: "/quadras", label: "Quadras", icon: SquareDashedBottom, keywords: "horarios bloqueios mensalistas preco", permission: "courts.manage" },
      { to: "/produtos", label: "Produtos e estoque", icon: Package, keywords: "bar estoque", permission: "products.manage" },
    ],
  },
  {
    label: "Sistema",
    items: [{ to: "/configuracoes", label: "Configurações", icon: Cog, keywords: "link agendamento arena tema equipe usuarios atividade" }],
  },
];

export function visibleNavGroups(can: (p: Permission) => boolean) {
  return NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !i.permission || can(i.permission)) })).filter((g) => g.items.length > 0);
}
