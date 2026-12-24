import { FormEvent, useEffect, useMemo, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Lock, Plus, ReceiptText, Search, Trash2, Unlock, X } from "lucide-react";
import { api } from "../lib/api";
import { useFeedback } from "../context/FeedbackContext";
import { CashState, PaymentMethod, Product, Tab } from "../types";
import { errorMessage, formatDateTime, formatMoney, METHOD_LABELS } from "../lib/format";
import { PageHeader } from "../components/ui/PageHeader";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Field";
import { Modal } from "../components/ui/Modal";
import { Badge } from "../components/ui/Badge";
import { Skeleton, SkeletonRows } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";

const METHODS: PaymentMethod[] = ["PIX", "DINHEIRO", "CARTAO_DEBITO", "CARTAO_CREDITO", "OUTRO"];

function CashBar({ cash, onChanged }: { cash: CashState | null | undefined; onChanged: () => void }) {
  const { toast } = useFeedback();
  const [modal, setModal] = useState<null | "abrir" | "SANGRIA" | "SUPRIMENTO" | "fechar">(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function openModal(m: typeof modal) {
    setModal(m);
    setAmount("");
    setReason("");
    setError("");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      if (modal === "abrir") {
        await api.post("/caixa/abrir", { openingAmount: Number(amount || 0) });
        toast("Caixa aberto");
      } else if (modal === "fechar") {
        const res = await api.post("/caixa/fechar", { countedAmount: Number(amount), notes: reason || undefined });
        const d = res.data.difference as number;
        toast(d === 0 ? "Caixa fechado sem diferença" : d > 0 ? `Caixa fechado com sobra de ${formatMoney(d)}` : `Caixa fechado com falta de ${formatMoney(-d)}`, {
          tone: d === 0 ? "ok" : "error",
        });
      } else if (modal) {
        await api.post("/caixa/movimentos", { type: modal, amount: Number(amount), reason });
        toast(modal === "SANGRIA" ? "Retirada registrada" : "Reforço registrado");
      }
      setModal(null);
      onChanged();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível concluir."));
    } finally {
      setSaving(false);
    }
  }

  if (cash === undefined) return <Skeleton className="h-16 w-full" />;

  return (
    <>
      {cash ? (
        <Card className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
          <span className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-ok-soft text-ok">
              <Unlock className="h-4 w-4" />
            </span>
            <span>
              <span className="block text-sm font-semibold text-ink">Caixa aberto</span>
              <span className="block text-xs text-ink-muted">
                {cash.session.openedBy?.split(" ")[0]} · {formatDateTime(cash.session.openedAt)}
              </span>
            </span>
          </span>
          <span>
            <span className="block text-xs text-ink-muted">Dinheiro em caixa</span>
            <span className="num block text-[17px] font-bold text-ink">{formatMoney(cash.expectedCash)}</span>
          </span>
          <span>
            <span className="block text-xs text-ink-muted">Recebido no turno</span>
            <span className="num block text-[17px] font-bold text-ink">{formatMoney(cash.totalReceived)}</span>
          </span>
          <span className="ml-auto flex flex-wrap gap-2">
            <Button size="sm" icon={<ArrowUpFromLine className="h-4 w-4" />} onClick={() => openModal("SANGRIA")}>
              Retirada
            </Button>
            <Button size="sm" icon={<ArrowDownToLine className="h-4 w-4" />} onClick={() => openModal("SUPRIMENTO")}>
              Reforço
            </Button>
            <Button size="sm" variant="primary" icon={<Lock className="h-4 w-4" />} onClick={() => openModal("fechar")}>
              Fechar caixa
            </Button>
          </span>
        </Card>
      ) : (
        <Card className="flex flex-wrap items-center gap-4 border-dashed p-4">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-sunken text-ink-muted">
            <Lock className="h-4 w-4" />
          </span>
          <span className="flex-1 text-sm">
            <span className="block font-semibold text-ink">Caixa fechado</span>
            <span className="block text-ink-muted">Abra o caixa no começo do turno para conferir o dinheiro no fim.</span>
          </span>
          <Button variant="primary" onClick={() => openModal("abrir")}>
            Abrir caixa
          </Button>
        </Card>
      )}

      <Modal
        open={modal !== null}
        onClose={() => setModal(null)}
        size="sm"
        title={modal === "abrir" ? "Abrir caixa" : modal === "fechar" ? "Fechar caixa" : modal === "SANGRIA" ? "Retirar dinheiro" : "Reforçar o troco"}
        description={
          modal === "fechar" && cash
            ? `Confira o dinheiro em caixa. Valor esperado: ${formatMoney(cash.expectedCash)}.`
            : modal === "abrir"
              ? "Informe o valor de troco disponível em caixa."
              : undefined
        }
      >
        <form onSubmit={submit} className="space-y-4">
          {modal === "fechar" && cash && (
            <dl className="grid grid-cols-2 gap-2 rounded-lg bg-surface-sunken p-3 text-sm">
              <dt className="text-ink-muted">Troco inicial</dt>
              <dd className="num text-right">{formatMoney(cash.session.openingAmount)}</dd>
              <dt className="text-ink-muted">Dinheiro recebido</dt>
              <dd className="num text-right">{formatMoney(cash.cashIn)}</dd>
              <dt className="text-ink-muted">Reforços</dt>
              <dd className="num text-right">{formatMoney(cash.supply)}</dd>
              <dt className="text-ink-muted">Retiradas</dt>
              <dd className="num text-right">− {formatMoney(cash.withdrawals)}</dd>
              {cash.byMethod
                .filter((m) => m.method !== "DINHEIRO")
                .map((m) => (
                  <div key={m.method} className="contents text-ink-muted">
                    <dt>{METHOD_LABELS[m.method]} (fora do caixa)</dt>
                    <dd className="num text-right">{formatMoney(m.total)}</dd>
                  </div>
                ))}
            </dl>
          )}
          <Input
            label={modal === "fechar" ? "Dinheiro contado (R$)" : modal === "abrir" ? "Troco (R$)" : "Valor (R$)"}
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required={modal !== "abrir"}
            autoFocus
          />
          {modal !== "abrir" && (
            <Input
              label={modal === "fechar" ? "Observação" : "Motivo"}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required={modal === "SANGRIA" || modal === "SUPRIMENTO"}
              placeholder={modal === "SANGRIA" ? "Depósito no banco, pagamento do gelo..." : modal === "fechar" ? "Opcional" : "Troco extra"}
            />
          )}
          {error && <p className="text-sm text-bad">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setModal(null)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Confirmar
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

function TabPanel({ tab, products, onChanged, onClosed }: { tab: Tab; products: Product[]; onChanged: (t: Tab) => void; onClosed: () => void }) {
  const { toast, confirm } = useFeedback();
  const [query, setQuery] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("PIX");
  const [amount, setAmount] = useState(String(tab.remaining || ""));
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState(false);
  const [customItem, setCustomItem] = useState({ name: "", unitPrice: "" });

  useEffect(() => setAmount(tab.remaining > 0 ? String(tab.remaining) : ""), [tab.remaining]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? products.filter((p) => p.name.toLowerCase().includes(q)) : products;
  }, [products, query]);

  async function run<T>(fn: () => Promise<T>, fallback: string) {
    setBusy(true);
    try {
      return await fn();
    } catch (err) {
      toast(errorMessage(err, fallback), { tone: "error" });
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  async function add(p: Product) {
    const res = await run(() => api.post<Tab>(`/comandas/${tab.id}/itens`, { productId: p.id, quantity: 1 }), "Não foi possível adicionar.");
    if (res) onChanged(res.data);
  }

  async function addCustom(e: FormEvent) {
    e.preventDefault();
    const res = await run(
      () => api.post<Tab>(`/comandas/${tab.id}/itens`, { name: customItem.name, unitPrice: Number(customItem.unitPrice), quantity: 1 }),
      "Não foi possível adicionar.",
    );
    if (res) {
      onChanged(res.data);
      setCustom(false);
      setCustomItem({ name: "", unitPrice: "" });
    }
  }

  async function removeItem(itemId: string) {
    const res = await run(() => api.delete<Tab>(`/comandas/${tab.id}/itens/${itemId}`), "Não foi possível tirar o item.");
    if (res) onChanged(res.data);
  }

  async function pay(e: FormEvent) {
    e.preventDefault();
    const res = await run(() => api.post<Tab>(`/comandas/${tab.id}/pagamentos`, { amount: Number(amount), method }), "Não foi possível receber.");
    if (res) {
      onChanged(res.data);
      toast(`${formatMoney(Number(amount))} recebido no ${METHOD_LABELS[method]}`);
    }
  }

  async function close() {
    const res = await run(() => api.post<Tab>(`/comandas/${tab.id}/fechar`), "Não foi possível fechar.");
    if (res) {
      toast(`Comanda ${tab.number} fechada`);
      onClosed();
    }
  }

  async function cancel() {
    const ok = await confirm({ title: `Cancelar a comanda ${tab.number}?`, description: "Os itens serão devolvidos ao estoque.", confirmLabel: "Cancelar comanda", danger: true });
    if (!ok) return;
    const res = await run(() => api.post(`/comandas/${tab.id}/cancelar`), "Não foi possível cancelar.");
    if (res) {
      toast("Comanda cancelada");
      onClosed();
    }
  }

  const items = tab.items.filter((i) => !i.canceledAt);
  // Same product added several times shows as one line with the total quantity.
  const grouped = Object.values(
    items.reduce<Record<string, { key: string; name: string; unitPrice: number; quantity: number; lastId: string }>>((acc, i) => {
      const key = `${i.productId ?? i.name}|${i.unitPrice}`;
      acc[key] ??= { key, name: i.name, unitPrice: Number(i.unitPrice), quantity: 0, lastId: i.id };
      acc[key].quantity += i.quantity;
      acc[key].lastId = i.id;
      return acc;
    }, {}),
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <Card className="p-4">
        <div className="mb-3 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar produto"
              aria-label="Buscar produto"
              className="h-10 w-full rounded-lg border border-line-strong bg-surface-raised pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint focus:border-brand focus:outline-none"
            />
          </div>
          <Button size="sm" onClick={() => setCustom(true)}>
            Item avulso
          </Button>
        </div>
        {products.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink-muted">Cadastre os produtos do bar em Produtos e estoque.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {filtered.map((p) => {
              const out = p.stockQty !== null && p.stockQty <= 0;
              return (
                <button
                  key={p.id}
                  disabled={busy || out}
                  onClick={() => add(p)}
                  className="flex min-h-[72px] flex-col justify-between rounded-lg border border-line bg-surface-raised p-2.5 text-left transition-colors hover:border-brand/50 hover:bg-brand-soft/40 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className="line-clamp-2 text-[13px] font-semibold leading-tight text-ink">{p.name}</span>
                  <span className="mt-1 flex items-center justify-between gap-1">
                    <span className="num text-[13px] text-ink-soft">{formatMoney(p.price)}</span>
                    {p.stockQty !== null && (
                      <span className={`num text-[11px] ${out ? "text-bad" : p.minStock !== null && p.stockQty <= p.minStock ? "text-warn" : "text-ink-muted"}`}>
                        {out ? "Sem estoque" : `${p.stockQty} un`}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </Card>

      <Card className="flex flex-col p-0">
        <div className="flex items-start justify-between gap-2 border-b border-line px-4 py-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-ink-muted">Comanda {tab.number}</p>
            <p className="truncate text-base font-semibold text-ink">{tab.label}</p>
          </div>
          <button onClick={cancel} className="text-xs font-semibold text-ink-muted hover:text-bad">
            Cancelar comanda
          </button>
        </div>
        <div className="flex-1 px-4 py-2">
          {grouped.length === 0 ? (
            <p className="py-6 text-center text-sm text-ink-muted">Selecione os produtos para lançá-los.</p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {grouped.map((g) => (
                <li key={g.key} className="flex items-center gap-2 py-2 text-sm">
                  <span className="num w-8 font-semibold text-ink">{g.quantity}x</span>
                  <span className="min-w-0 flex-1 truncate text-ink">{g.name}</span>
                  <span className="num text-ink-soft">{formatMoney(g.unitPrice * g.quantity)}</span>
                  <button onClick={() => removeItem(g.lastId)} disabled={busy} aria-label={`Tirar um ${g.name}`} className="rounded p-1 text-ink-muted hover:bg-bad-soft hover:text-bad">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="space-y-3 border-t border-line px-4 py-3">
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-ink-muted">Total</span>
            <span className="num text-xl font-bold text-ink">{formatMoney(tab.total)}</span>
          </div>
          {tab.payments.filter((p) => !p.voidedAt).length > 0 && (
            <ul className="space-y-1 text-xs text-ink-muted">
              {tab.payments
                .filter((p) => !p.voidedAt)
                .map((p) => (
                  <li key={p.id} className="flex justify-between">
                    <span>{METHOD_LABELS[p.method]}</span>
                    <span className="num">{formatMoney(p.amount)}</span>
                  </li>
                ))}
              <li className="flex justify-between font-semibold text-ink">
                <span>Falta</span>
                <span className="num">{formatMoney(tab.remaining)}</span>
              </li>
            </ul>
          )}
          {tab.total > 0 && tab.remaining > 0 && (
            <form onSubmit={pay} className="space-y-2">
              <div className="flex flex-wrap gap-1">
                {METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    aria-pressed={method === m}
                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${method === m ? "border-brand bg-brand-soft text-brand" : "border-line-strong text-ink-soft"}`}
                  >
                    {METHOD_LABELS[m]}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <Input aria-label="Valor" type="number" min="0.01" step="0.01" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required className="flex-1" />
                <Button type="submit" variant="primary" loading={busy}>
                  Receber
                </Button>
              </div>
            </form>
          )}
          {tab.total > 0 && tab.remaining <= 0 && (
            <Button variant="primary" className="w-full" onClick={close} loading={busy}>
              Fechar comanda
            </Button>
          )}
        </div>
      </Card>

      <Modal open={custom} onClose={() => setCustom(false)} size="sm" title="Item avulso" description="Item não cadastrado, como aluguel de bola ou colete.">
        <form onSubmit={addCustom} className="space-y-4">
          <Input label="Descrição" value={customItem.name} onChange={(e) => setCustomItem({ ...customItem, name: e.target.value })} required />
          <Input label="Preço (R$)" type="number" min="0.01" step="0.01" inputMode="decimal" value={customItem.unitPrice} onChange={(e) => setCustomItem({ ...customItem, unitPrice: e.target.value })} required />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setCustom(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" loading={busy}>
              Lançar
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function BarPage() {
  const { toast } = useFeedback();
  const [cash, setCash] = useState<CashState | null | undefined>(undefined);
  const [tabs, setTabs] = useState<Tab[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [label, setLabel] = useState("");

  function loadCash() {
    api.get<CashState | null>("/caixa/atual").then((res) => setCash(res.data));
  }
  function loadTabs() {
    api.get<Tab[]>("/comandas").then((res) => setTabs(res.data));
    api.get<Product[]>("/products").then((res) => setProducts(res.data));
  }
  useEffect(() => {
    loadCash();
    loadTabs();
  }, []);

  async function createTab(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await api.post<Tab>("/comandas", { label });
      setTabs((t) => [...(t ?? []), res.data]);
      setSelectedId(res.data.id);
      setNewOpen(false);
      setLabel("");
    } catch (err) {
      toast(errorMessage(err, "Não foi possível abrir a comanda."), { tone: "error" });
    }
  }

  const selected = tabs?.find((t) => t.id === selectedId) ?? null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Bar e caixa"
        description="Comandas abertas, vendas do bar e movimentação de caixa do turno."
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setNewOpen(true)}>
            Nova comanda
          </Button>
        }
      />

      <CashBar cash={cash} onChanged={loadCash} />

      {tabs === null ? (
        <Card>
          <SkeletonRows rows={3} />
        </Card>
      ) : tabs.length === 0 ? (
        <EmptyState
          icon={<ReceiptText className="h-5 w-5" />}
          title="Nenhuma comanda aberta"
          description="Abra uma comanda por mesa, time ou cliente. Os produtos lançados são baixados do estoque imediatamente."
          action={<Button onClick={() => setNewOpen(true)}>Abrir comanda</Button>}
        />
      ) : (
        <>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 no-scrollbar">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setSelectedId(t.id)}
                className={`min-w-[150px] shrink-0 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                  selectedId === t.id ? "border-brand bg-brand-soft" : "border-line bg-surface-raised hover:border-line-strong"
                }`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink-muted">Nº {t.number}</span>
                  {t.total > 0 && t.remaining <= 0 && <Badge tone="ok">Pago</Badge>}
                </span>
                <span className="block truncate text-sm font-semibold text-ink">{t.label}</span>
                <span className="num block text-sm text-ink-soft">{formatMoney(t.total)}</span>
              </button>
            ))}
          </div>
          {selected ? (
            <TabPanel
              key={selected.id}
              tab={selected}
              products={products}
              onChanged={(t) => {
                setTabs((all) => all?.map((x) => (x.id === t.id ? t : x)) ?? null);
                api.get<Product[]>("/products").then((res) => setProducts(res.data));
                loadCash();
              }}
              onClosed={() => {
                setSelectedId(null);
                loadTabs();
                loadCash();
              }}
            />
          ) : (
            <p className="text-sm text-ink-muted">Selecione uma comanda para lançar produtos ou registrar o pagamento.</p>
          )}
        </>
      )}

      <Modal open={newOpen} onClose={() => setNewOpen(false)} size="sm" title="Nova comanda">
        <form onSubmit={createTab} className="space-y-4">
          <Input label="Nome da comanda" value={label} onChange={(e) => setLabel(e.target.value)} required placeholder="Mesa 4, Time do Rafael, Quadra 2..." />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setNewOpen(false)} icon={<X className="h-4 w-4" />}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary">
              Abrir
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
