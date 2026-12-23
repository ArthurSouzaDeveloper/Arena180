import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { FullPageLoader } from "./FullPageLoader";

export function SuperadminRoute() {
  const { user, loading } = useAuth();

  if (loading) {
    return <FullPageLoader />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role !== "SUPERADMIN") {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
