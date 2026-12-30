export interface Quadra {
  id: string;
  name: string;
  slug: string;
}

export type Permission =
  | "revenue.view"
  | "bookings.manage"
  | "courts.manage"
  | "products.manage"
  | "rachas.manage"
  | "customers.manage"
  | "customers.privacy"
  | "users.manage"
  | "audit.view"
  | "finance.manage"
  | "cash.operate"
  | "settings.manage"
  | "events.manage";

export type StaffRole = "OWNER" | "MANAGER" | "RECEPTION";

export interface User {
  id: string;
  name: string;
  email: string;
  role: StaffRole | "SUPERADMIN";
  permissions: Permission[];
}

export interface StaffUser {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  active: boolean;
  createdAt: string;
}

export interface AuditEvent {
  id: string;
  userName: string | null;
  action: string;
  entity: string;
  summary: string;
  createdAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  anonymizedAt: string | null;
  createdAt: string;
}

export interface CustomerListItem extends Customer {
  bookingsCount: number;
  totalSpent: number;
  lastBookingDate: string | null;
  noShowCount: number;
}

export interface CustomerDetail extends Customer {
  bookings: {
    id: string;
    courtId: string;
    date: string;
    startTime: string;
    endTime: string;
    totalPrice: string;
    status: string;
    subscriptionId: string | null;
    noShowAt: string | null;
    court: { name: string };
  }[];
  subscriptions: {
    id: string;
    weekday: number;
    startTime: string;
    endTime: string;
    status: string;
    pricePerOccurrence: string;
    court: { name: string };
  }[];
  stats: { playedCount: number; totalSpent: number };
  noShowCount: number;
  depositRequired: boolean;
}

export interface ArenaSettings {
  id: string;
  name: string;
  slug: string;
  contactPhone: string | null;
  noShowDepositAfter: number | null;
  noShowDepositPercent: number;
  logoUrl: string | null;
  coverUrl: string | null;
  brandColor: string | null;
  about: string | null;
  address: string | null;
  instagram: string | null;
  privacyEmail: string | null;
  amenities: string[];
  showEventsPublicly: boolean;
}

export interface MensalistaRow {
  id: string;
  courtId: string;
  courtName: string;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  weekday: number;
  startTime: string;
  endTime: string;
  pricePerOccurrence: number;
  createdAt: string;
  games: number;
  noShows: number;
  total: number;
  paid: number;
  remaining: number;
  nextDate: string | null;
}

export interface MensalistaOverview {
  month: string;
  subscriptions: MensalistaRow[];
  totals: { active: number; expected?: number; paid?: number; remaining?: number };
}

export interface Arena {
  id: string;
  name: string;
  slug: string;
  active: boolean;
  createdAt: string;
  users: { id: string; name: string; email: string }[];
  _count: { courts: number; rachas: number };
  billing: { status: import("../components/Billing").BillingStatus; dueDate: string | null; blockOn: string | null; fee: number };
}

export interface Product {
  id: string;
  name: string;
  price: string;
  photoUrl: string | null;
  category: string | null;
  stockQty: number | null;
  minStock: number | null;
  cost: string | null;
}

export interface StockMovement {
  id: string;
  type: "ENTRADA" | "VENDA" | "ESTORNO_VENDA" | "AJUSTE" | "PERDA";
  quantity: number;
  unitCost: string | null;
  reason: string | null;
  userName: string | null;
  createdAt: string;
}

export interface TabItem {
  id: string;
  productId: string | null;
  name: string;
  unitPrice: string;
  quantity: number;
  addedBy: string | null;
  canceledAt: string | null;
  createdAt: string;
}

export interface Tab {
  id: string;
  number: number;
  label: string;
  status: "ABERTA" | "FECHADA" | "CANCELADA";
  openedBy: string | null;
  createdAt: string;
  closedAt: string | null;
  items: TabItem[];
  payments: Payment[];
  total: number;
  paid: number;
  remaining: number;
}

export interface CashState {
  session: { id: string; openedBy: string | null; openedAt: string; openingAmount: string };
  byMethod: { method: PaymentMethod; total: number }[];
  totalReceived: number;
  cashIn: number;
  supply: number;
  withdrawals: number;
  expectedCash: number;
  movements: { id: string; type: "SANGRIA" | "SUPRIMENTO"; amount: string; reason: string; userName: string | null; createdAt: string }[];
}

export interface CashSessionSummary {
  id: string;
  openedBy: string | null;
  openedAt: string;
  closedBy: string | null;
  closedAt: string;
  openingAmount: string;
  expectedAmount: string;
  countedAmount: string;
  difference: number;
  notes: string | null;
}

export interface RachaItem {
  id: string;
  productId: string | null;
  name: string;
  unitPrice: string;
  quantity: number;
}

export interface Racha {
  id: string;
  courtValue: string;
  playersCount: number;
  totalValue: string;
  valuePerHead: string;
  status: "ABERTA" | "FECHADA";
  playedAt: string;
  items: RachaItem[];
}

export interface RevenueBreakdown {
  total: number;
  bookings: number;
  bookingsCount: number;
  rachas: number;
}

export interface DashboardSummary {
  revenueToday: number;
  revenueWeek: number;
  revenueMonth: number;
  breakdown: { today: RevenueBreakdown; week: RevenueBreakdown; month: RevenueBreakdown };
  totalRachas: number;
}

export interface ReservationRow {
  id: string;
  courtId: string;
  court: { name: string };
  date: string;
  startTime: string;
  endTime: string;
  customerName: string;
  customerPhone: string;
  totalPrice: string;
  status: "CONFIRMADA" | "CANCELADA" | "PENDENTE_PAGAMENTO";
  subscriptionId: string | null;
  customerId?: string | null;
  paidAmount?: number;
  source?: "ONLINE" | "BALCAO";
  notes?: string | null;
  noShowAt?: string | null;
  noShowBy?: string | null;
  holdExpiresAt?: string | null;
  depositAmount?: string | null;
  classGroupId?: string | null;
}

export interface AgendaCourt {
  id: string;
  name: string;
  sport: string | null;
  slotMinutes: number;
  hourlyRate: string;
  hours: { openTime: string; closeTime: string; closed: boolean } | null;
  blocks: { id: string; startTime: string | null; endTime: string | null; reason: string | null }[];
}

export interface AgendaDay {
  date: string;
  courts: AgendaCourt[];
  bookings: Omit<ReservationRow, "court">[];
}

export interface CourtHours {
  id: string;
  weekday: number;
  openTime: string;
  closeTime: string;
  closed: boolean;
}

export interface CourtBlock {
  id: string;
  date: string;
  startTime: string | null;
  endTime: string | null;
  reason: string | null;
}

export interface Court {
  id: string;
  name: string;
  hourlyRate: string;
  slotMinutes: number;
  extraBlockMinutes: number;
  extraBlockPrice: string | null;
  mensalistaHourlyRate: string | null;
  sport: string | null;
  description: string | null;
  photoUrl: string | null;
  active: boolean;
  hours: CourtHours[];
  blocks: CourtBlock[];
}

export interface AvailabilitySlot {
  startTime: string;
  endTime: string;
  available: boolean;
}

export interface Availability {
  open: boolean;
  reason?: string;
  hourlyRate?: string;
  slotMinutes?: number;
  extraBlockMinutes?: number;
  extraBlockPrice?: string | null;
  slots: AvailabilitySlot[];
}

export interface PublicCourt {
  id: string;
  name: string;
  sport: string | null;
  description: string | null;
  photoUrl: string | null;
  hourlyRate: string;
  slotMinutes: number;
  extraBlockMinutes: number;
  extraBlockPrice: string | null;
  mensalistaHourlyRate: string | null;
}

export interface OpeningHours {
  weekday: number;
  closed: boolean;
  openTime?: string;
  closeTime?: string;
}

export interface PublicClass {
  id: string;
  name: string;
  weekdays: number[];
  startTime: string;
  endTime: string;
  capacity: number;
  spotsLeft: number;
  monthlyPrice: string;
  court: { name: string; sport: string | null };
}

export interface PublicTournament {
  id: string;
  name: string;
  sport: string | null;
  format: "MATA_MATA" | "PONTOS_CORRIDOS";
  startDate: string;
  entryFee: string | null;
}

export interface PublicEvents {
  classes: PublicClass[];
  tournaments: PublicTournament[];
}

export type DayLevel = "LIVRE" | "POUCAS" | "LOTADO" | "FECHADO";

export interface DaySummary {
  date: string;
  free: number;
  total: number;
  level: DayLevel;
}

export interface GridCourt {
  id: string;
  name: string;
  sport: string | null;
  photoUrl: string | null;
  hourlyRate: string;
  slotMinutes: number;
  open: boolean;
  slots: AvailabilitySlot[];
}

export interface PublicCourtsResponse {
  arenaName: string;
  contactPhone: string | null;
  brand: import("../lib/brand").ArenaBrand;
  courts: PublicCourt[];
}

export interface Booking {
  id: string;
  courtId: string;
  date: string;
  startTime: string;
  endTime: string;
  customerName: string;
  customerPhone: string;
  totalPrice: string;
  status: "CONFIRMADA" | "CANCELADA" | "PENDENTE_PAGAMENTO";
  cancelToken: string;
  depositAmount: string | null;
  paymentMode: "DEPOSITO" | "INTEGRAL" | null;
  holdExpiresAt?: string | null;
  depositRequired?: { amount: number; holdExpiresAt: string; contactPhone: string | null } | null;
}

export interface BookingWithCourt extends Booking {
  court: { name: string };
  cancellable: boolean;
  cancelMinHoursBefore: number;
}

export interface MensalistaHours {
  open: boolean;
  openTime?: string;
  closeTime?: string;
  slotMinutes?: number;
  pricePerOccurrence?: number;
}

export interface MensalistaQuote {
  dates: string[];
  endTime: string;
  pricePerOccurrence: number;
  totalPrice: number;
}

export interface Subscription {
  id: string;
  courtId: string;
  customerName: string;
  customerPhone: string;
  weekday: number;
  startTime: string;
  endTime: string;
  pricePerOccurrence: string;
  depositAmount: string | null;
  status: "AGUARDANDO_PAGAMENTO" | "ATIVA" | "CANCELADA";
  cancelToken: string;
  dates?: string[];
  totalPrice?: number;
}

export type PaymentMethod = "DINHEIRO" | "PIX" | "CARTAO_DEBITO" | "CARTAO_CREDITO" | "OUTRO";

export interface Payment {
  id: string;
  amount: string;
  method: PaymentMethod;
  notes: string | null;
  paidAt: string;
  receivedBy: string | null;
  voidedAt: string | null;
  voidedBy: string | null;
}

export interface BookingPayments {
  total: number;
  paid: number;
  remaining: number;
  /** Set while the booking waits for the deposit of a player who often misses games. */
  depositDue: number | null;
  payments: Payment[];
}

export interface FinanceEntry {
  id: string;
  type: "RECEITA" | "DESPESA";
  category: string;
  description: string;
  amount: string;
  dueDate: string;
  paidAt: string | null;
  method: PaymentMethod | null;
  notes: string | null;
}

export interface FinanceSummary {
  from: string;
  to: string;
  financeStartDate: string;
  received: number;
  receivedBreakdown: { bookings: number; tabs: number; classes: number; tournaments: number; rachas: number; otherIncome: number };
  byMethod: { method: PaymentMethod; total: number }[];
  expenses: number;
  expensesByCategory: { category: string; total: number }[];
  balance: number;
  receivablesTotal: number;
  receivables: {
    id: string;
    courtId: string;
    date: string;
    startTime: string;
    endTime: string;
    customerName: string;
    customerPhone: string;
    customerId: string | null;
    totalPrice: string;
    paidAmount: number;
    remaining: number;
    noShowAt: string | null;
    subscriptionId: string | null;
    court: { name: string };
  }[];
  upcomingBills: FinanceEntry[];
  series: { date: string; received: number; expenses: number }[];
}

export interface ReportOverview {
  from: string;
  to: string;
  occupancy: number;
  games: number;
  bookedRevenue: number;
  barRevenue: number;
  bySource: { online: number; balcao: number; mensalistas: number };
  cancellations: number;
  noShows: number;
  noShowRate: number;
  newCustomers: number;
  courts: { courtId: string; name: string; games: number; revenue: number; occupancy: number }[];
  heatmap: { weekday: number; hour: number; rate: number }[];
  topCustomers: { customerId: string; name: string; games: number; total: number }[];
  topProducts: { name: string; quantity: number; total: number }[];
}

export type TemplateKey = "lembrete" | "cobranca" | "saudade";

export interface CommunicationOverview {
  arenaName: string;
  month: string;
  tomorrow: string;
  templates: Record<TemplateKey, string>;
  defaults: Record<TemplateKey, string>;
  reminders: { id: string; customerName: string; customerPhone: string; startTime: string; endTime: string; subscriptionId: string | null; courtName: string }[];
  dues: { subscriptionId: string; customerName: string; customerPhone: string; remaining: number; games: number }[];
  inactive: { customerId: string; name: string; phone: string; lastGame: string }[];
}

export interface Teacher {
  id: string;
  name: string;
  phone: string | null;
  active: boolean;
  _count: { classes: number };
}

export interface ClassGroupItem {
  id: string;
  name: string;
  teacher: { id: string; name: string } | null;
  court: { name: string };
  courtId: string;
  weekdays: number[];
  startTime: string;
  endTime: string;
  capacity: number;
  monthlyPrice: number;
  classPrice: number | null;
  students: number;
  nextDate: string | null;
}

export interface ClassStudent {
  id: string;
  plan: "MENSAL" | "PACOTE";
  credits: number;
  presences: number;
  paidThisMonth: boolean | null;
  customer: { id: string; name: string; phone: string | null };
}

export interface ClassGroupDetail extends Omit<ClassGroupItem, "students" | "nextDate"> {
  teacher: { id: string; name: string; phone: string | null } | null;
  month: string;
  students: ClassStudent[];
  sessions: { id: string; date: string; startTime: string; endTime: string; attendances: { enrollmentId: string; present: boolean }[] }[];
}

export type TournamentStatus = "INSCRICOES" | "EM_ANDAMENTO" | "ENCERRADO";

export interface TournamentItem {
  id: string;
  name: string;
  sport: string | null;
  format: "MATA_MATA" | "PONTOS_CORRIDOS";
  startDate: string;
  entryFee: number | null;
  status: TournamentStatus;
  teams: number;
}

export interface TournamentMatch {
  id: string;
  round: number;
  position: number;
  teamAId: string | null;
  teamBId: string | null;
  scoreA: number | null;
  scoreB: number | null;
  winnerId: string | null;
  courtName: string | null;
  scheduledAt: string | null;
}

export interface TournamentDetail extends Omit<TournamentItem, "teams"> {
  teams: { id: string; name: string; contactName: string | null; contactPhone: string | null; paid: boolean; paymentId: string | null }[];
  matches: TournamentMatch[];
  standings: { teamId: string; name: string; played: number; wins: number; draws: number; losses: number; goalsFor: number; goalsAgainst: number; goalDiff: number; points: number }[] | null;
  champion: string | null;
}
