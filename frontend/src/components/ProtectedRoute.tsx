import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { IntroOverlay, SplashScreen } from "./Motion";

export function ProtectedRoute() {
  const { user, loading } = useAuth();

  if (loading) {
    return <SplashScreen />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role === "SUPERADMIN") {
    return <Navigate to="/superadmin" replace />;
  }

  return (
    <>
      <Outlet />
      <IntroOverlay name={user.name} />
    </>
  );
}
