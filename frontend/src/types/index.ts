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
  | "audit.view";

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
}

export interface Arena {
  id: string;
  name: string;
  slug: string;
  active: boolean;
  createdAt: string;
  users: { id: string; name: string; email: string }[];
  _count: { courts: number; rachas: number };
}

export interface Product {
  id: string;
  name: string;
  price: string;
  photoUrl: string | null;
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
  source?: "ONLINE" | "BALCAO";
  notes?: string | null;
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
  hourlyRate: string;
  slotMinutes: number;
  extraBlockMinutes: number;
  extraBlockPrice: string | null;
  mensalistaHourlyRate: string | null;
}

export interface PublicCourtsResponse {
  arenaName: string;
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
