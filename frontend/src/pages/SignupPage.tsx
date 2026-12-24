import { FormEvent, useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Check } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/api";
import { errorMessage, formatMoney } from "../lib/format";
import { Input } from "../components/ui/Field";
import { Button } from "../components/ui/Button";
import { Alert } from "../components/ui/Alert";
import { FullPageLoader } from "../components/FullPageLoader";

interface SignupInfo {
  open: boolean;
  trialDays: number | null;
  monthlyFee: number | null;
}

/** Self-service sign-up of a new arena: arena, owner account and free trial in one step. */
export function SignupPage() {
  const { user, loginWithToken } = useAuth();
  const navigate = useNavigate();
  const [info, setInfo] = useState<SignupInfo | null>(null);
  const [form, setForm] = useState({ arenaName: "", ownerName: "", email: "", phone: "", password: "" });
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api.get<SignupInfo>("/cadastro").then((res) => setInfo(res.data)).catch(() => setInfo({ open: false, trialDays: null, monthlyFee: null }));
  }, []);

  if (user) return <Navigate to="/" replace />;
  if (!info) return <FullPageLoader />;

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.post("/cadastro", { ...form, acceptedTerms: terms });
      await loginWithToken(res.data.token);
      navigate("/", { replace: true });
    } catch (err) {
      setError(errorMessage(err, "Não foi possível criar a conta."));
      setSubmitting(false);
    }
  }

  const perks = [
    "Agenda das quadras e reservas pelo link, sem o cliente precisar de conta",
    "Mensalistas, aulas, torneios, bar e caixa",
    "Financeiro e relatórios da arena",
  ];

  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_560px]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-navy p-12 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#2F6BFF] text-sm font-extrabold">180</span>
          <span className="text-lg font-bold">Arena180</span>
        </div>
        <div className="max-w-md">
          <p className="text-[34px] font-bold leading-tight tracking-tight">Sua arena funcionando no Arena180 em poucos minutos.</p>
          <ul className="mt-6 space-y-3 text-[15px] text-[#DCE3EE]">
            {perks.map((p) => (
              <li key={p} className="flex gap-3">
                <Check className="mt-0.5 h-5 w-5 shrink-0 text-[#6EE7B7]" /> {p}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-[#8293AD]">© {new Date().getFullYear()} Arena180</p>
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full border-[40px] border-white/5" />
      </div>

      <div className="flex items-center justify-center bg-surface-raised px-6 py-12">
        {!info.open ? (
          <div className="w-full max-w-sm space-y-4">
            <h1 className="text-2xl font-bold tracking-tight text-ink">Cadastro fechado</h1>
            <p className="text-sm text-ink-muted">No momento, o cadastro de novas arenas é realizado pelo suporte do Arena180.</p>
            <Link to="/login">
              <Button className="w-full">Voltar para o login</Button>
            </Link>
          </div>
        ) : (
          <form onSubmit={submit} className="w-full max-w-md space-y-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-ink">Criar conta da arena</h1>
              <p className="mt-1 text-sm text-ink-muted">
                {info.trialDays
                  ? `${info.trialDays} dias grátis, sem cartão. Depois, ${formatMoney(info.monthlyFee)} por mês.`
                  : "Crie a conta e comece a configurar sua arena."}
              </p>
            </div>
            {error && <Alert tone="error">{error}</Alert>}
            <Input label="Nome da arena" required maxLength={80} value={form.arenaName} onChange={set("arenaName")} placeholder="Ex.: Arena Beira-Rio" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Seu nome" required autoComplete="name" value={form.ownerName} onChange={set("ownerName")} />
              <Input label="Celular com DDD" required type="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} placeholder="(11) 99999-9999" />
            </div>
            <Input label="E-mail" required type="email" autoComplete="email" value={form.email} onChange={set("email")} hint="Utilizado para acessar o sistema." />
            <Input label="Senha" required type="password" autoComplete="new-password" minLength={10} value={form.password} onChange={set("password")} hint="Mínimo de 10 caracteres." />
            <label className="flex cursor-pointer items-start gap-3 text-sm text-ink-soft">
              <input type="checkbox" required checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand" />
              <span>
                Li e aceito os{" "}
                <Link to="/termos" target="_blank" className="font-semibold text-brand underline">
                  termos de uso
                </Link>
                .
              </span>
            </label>
            <Button type="submit" variant="primary" loading={submitting} disabled={!terms} className="h-11 w-full">
              Criar minha arena
            </Button>
            <p className="text-center text-[13px] text-ink-muted">
              Já tem conta?{" "}
              <Link to="/login" className="font-semibold text-brand">
                Entrar
              </Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
