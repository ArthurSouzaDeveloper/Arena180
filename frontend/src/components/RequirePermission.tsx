import { ReactNode } from "react";
import { Lock } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { Permission } from "../types";
import { EmptyState } from "./ui/EmptyState";

/** Shows a clear message instead of a broken screen when the profile can't use a page. */
export function RequirePermission({ permission, children }: { permission: Permission; children: ReactNode }) {
  const { can } = useAuth();
  if (can(permission)) return <>{children}</>;
  return (
    <EmptyState
      icon={<Lock className="h-5 w-5" />}
      title="Seu perfil não tem acesso a esta tela"
      description="Peça ao dono da arena para ajustar o seu perfil em Configurações, Equipe."
    />
  );
}
