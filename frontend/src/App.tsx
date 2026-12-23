import { ClassesPage } from "./pages/ClassesPage";
import { TournamentsPage } from "./pages/TournamentsPage";
import { ReportsPage } from "./pages/ReportsPage";
import { CommunicationPage } from "./pages/CommunicationPage";
import { MensalistasPage } from "./pages/MensalistasPage";
import { PrivacyPage } from "./pages/PrivacyPage";
import { TvPage } from "./pages/TvPage";
import { SignupPage } from "./pages/SignupPage";
import { TermsPage } from "./pages/TermsPage";
import { Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { SuperadminRoute } from "./components/SuperadminRoute";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ProductsPage } from "./pages/ProductsPage";
import { NewRachaPage } from "./pages/NewRachaPage";
import { RachaHistoryPage } from "./pages/RachaHistoryPage";
import { CourtsPage } from "./pages/CourtsPage";
import { ReservationsPage } from "./pages/ReservationsPage";
import { PublicBookingPage } from "./pages/PublicBookingPage";
import { CancelBookingPage } from "./pages/CancelBookingPage";
import { CancelSubscriptionPage } from "./pages/CancelSubscriptionPage";
import { MyBookingsPage } from "./pages/MyBookingsPage";
import { SuperadminPage } from "./pages/SuperadminPage";
import { SettingsPage } from "./pages/SettingsPage";
import { CustomersPage } from "./pages/CustomersPage";
import { AgendaPage } from "./pages/AgendaPage";
import { FinancePage } from "./pages/FinancePage";
import { BarPage } from "./pages/BarPage";
import { RequirePermission } from "./components/RequirePermission";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/cadastro" element={<SignupPage />} />
      <Route path="/termos" element={<TermsPage />} />
      <Route path="/agendar/:slug" element={<PublicBookingPage />} />
      <Route path="/agendar/:slug/cancelar/:bookingId" element={<CancelBookingPage />} />
      <Route path="/agendar/:slug/minhas-reservas" element={<MyBookingsPage />} />
      <Route path="/agendar/:slug/privacidade" element={<PrivacyPage />} />
      <Route path="/agendar/:slug/mensalista/:subscriptionId/cancelar" element={<CancelSubscriptionPage />} />
      <Route element={<SuperadminRoute />}>
        <Route path="/superadmin" element={<SuperadminPage />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route path="/tv" element={<TvPage />} />
        <Route element={<Layout />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/produtos" element={<RequirePermission permission="products.manage"><ProductsPage /></RequirePermission>} />
          <Route path="/quadras" element={<RequirePermission permission="courts.manage"><CourtsPage /></RequirePermission>} />
          <Route path="/clientes" element={<RequirePermission permission="customers.manage"><CustomersPage /></RequirePermission>} />
          <Route path="/agenda" element={<AgendaPage />} />
          <Route path="/bar" element={<RequirePermission permission="cash.operate"><BarPage /></RequirePermission>} />
          <Route path="/financeiro" element={<RequirePermission permission="finance.manage"><FinancePage /></RequirePermission>} />
          <Route path="/reservas" element={<ReservationsPage />} />
          <Route path="/mensalistas" element={<MensalistasPage />} />
          <Route path="/turmas" element={<ClassesPage />} />
          <Route path="/torneios" element={<TournamentsPage />} />
          <Route path="/relatorios" element={<RequirePermission permission="revenue.view"><ReportsPage /></RequirePermission>} />
          <Route path="/comunicacao" element={<RequirePermission permission="customers.manage"><CommunicationPage /></RequirePermission>} />
          <Route path="/rachas/nova" element={<NewRachaPage />} />
          <Route path="/rachas" element={<RachaHistoryPage />} />
          <Route path="/configuracoes" element={<SettingsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
