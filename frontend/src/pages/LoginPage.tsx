import { FormEvent, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { Input } from "../components/ui/Field";
import { Button } from "../components/ui/Button";
import { Alert } from "../components/ui/Alert";
import { errorMessage } from "../lib/format";
import { Logo } from "../components/Logo";
import { BouncingDots, Doors } from "../components/Motion";

export function LoginPage() {
  const { user, login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [signupOpen, setSignupOpen] = useState(false);
  // After a good sign-in the court gates close here, then the app opens them.
  const [gate, setGate] = useState<"idle" | "pending" | "closing">("idle");

  useEffect(() => {
    if (!user || gate !== "pending") return;
    setGate(window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "idle" : "closing");
  }, [user, gate]);

  useEffect(() => {
    if (gate !== "closing") return;
    const t = window.setTimeout(() => setGate("idle"), 450);
    return () => window.clearTimeout(t);
  }, [gate]);

  useEffect(() => {
    api.get("/cadastro").then((res) => setSignupOpen(Boolean(res.data.open))).catch(() => undefined);
  }, []);

  if (user && gate === "idle") {
    return <Navigate to={user.role === "SUPERADMIN" ? "/superadmin" : "/"} replace />;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    setGate("pending");
    try {
      await login(email, password);
    } catch (err) {
      setGate("idle");
      setError(errorMessage(err, "E-mail ou senha inválidos"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_520px]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-navy p-12 text-white lg:flex">
        <Logo tone="dark" size={36} textClassName="text-lg" />
        <div className="max-w-md">
          <p className="text-[34px] font-bold leading-tight tracking-tight">A agenda, as reservas e o caixa da sua arena num lugar só.</p>
          <p className="mt-4 text-[15px] text-[#C9D3E3]">Reservas on-line e gestão completa da arena em um só lugar.</p>
        </div>
        <p className="text-xs text-[#8293AD]">© {new Date().getFullYear()} Arena180</p>
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full border-[40px] border-white/5" />
        <div aria-hidden className="pointer-events-none absolute -bottom-32 right-24 h-72 w-72 rounded-full border-[28px] border-white/5" />
      </div>

      <div className="flex items-center justify-center bg-surface-raised px-6 py-12">
        <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-5">
          <div className="lg:hidden">
            <Logo tone="light" size={36} textClassName="text-lg" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink">Entrar</h1>
            <p className="mt-1 text-sm text-ink-muted">Acesso da equipe da arena.</p>
          </div>
          {error && <Alert tone="error">{error}</Alert>}
          <Input label="E-mail" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input label="Senha" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <Button type="submit" variant="primary" disabled={submitting} className="w-full disabled:!opacity-100" aria-label={submitting ? "Entrando" : undefined}>
            {submitting ? <BouncingDots /> : "Entrar"}
          </Button>
          <p className="text-center text-[13px] text-ink-muted">Esqueceu a senha? Entre em contato com o suporte do Arena180 para redefini-la.</p>
          {signupOpen && (
            <p className="border-t border-line pt-5 text-center text-sm text-ink-muted">
              Ainda não usa o Arena180?{" "}
              <Link to="/cadastro" className="font-semibold text-brand">
                Criar conta da arena
              </Link>
            </p>
          )}
        </form>
      </div>
      {gate === "closing" && <Doors phase="closing" />}
    </div>
  );
}
