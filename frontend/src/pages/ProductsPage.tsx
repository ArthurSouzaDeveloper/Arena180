import { FormEvent, useEffect, useRef, useState } from "react";
import { Boxes, ImageOff, Package, Plus, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { Product, StockMovement } from "../types";
import { errorMessage, formatDateTime, formatMoney } from "../lib/format";
import { PageHeader } from "../components/ui/PageHeader";
import { Card, CardHeader } from "../components/ui/Card";
import { Checkbox, Input } from "../components/ui/Field";
import { Button } from "../components/ui/Button";
import { Skeleton, SkeletonRows } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { Modal } from "../components/ui/Modal";
import { Badge } from "../components/ui/Badge";
import { useFeedback } from "../context/FeedbackContext";

const apiBaseUrl = (import.meta.env.VITE_API_URL ?? "http://localhost:4000/api").replace(/\/api\/?$/, "");
const CATEGORIES = ["Bebidas", "Cervejas", "Lanches", "Doces", "Acessórios", "Aluguel de material"];

const MOVE_LABELS: Record<StockMovement["type"], string> = {
  ENTRADA: "Entrada",
  VENDA: "Venda",
  ESTORNO_VENDA: "Venda cancelada",
  AJUSTE: "Ajuste",
  PERDA: "Perda",
};

export function stockBadge(p: Pick<Product, "stockQty" | "minStock">) {
  if (p.stockQty === null) return null;
  if (p.stockQty <= 0) return <Badge tone="bad">Sem estoque</Badge>;
  if (p.minStock !== null && p.stockQty <= p.minStock) return <Badge tone="warn">Acabando · {p.stockQty}</Badge>;
  return <Badge tone="neutral">{p.stockQty} em estoque</Badge>;
}

function StockModal({ product, onClose, onChanged }: { product: Product | null; onClose: () => void; onChanged: () => void }) {
  const { toast } = useFeedback();
  const [type, setType] = useState<"ENTRADA" | "PERDA" | "AJUSTE">("ENTRADA");
  const [quantity, setQuantity] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [moves, setMoves] = useState<StockMovement[] | null>(null);

  useEffect(() => {
    if (!product) return;
    setType(product.stockQty === null ? "AJUSTE" : "ENTRADA");
    setQuantity("");
    setUnitCost("");
    setReason("");
    setError("");
    setMoves(null);
    api.get<StockMovement[]>(`/products/${product.id}/movimentos`).then((res) => setMoves(res.data));
  }, [product]);

  if (!product) return null;
  const tracked = product.stockQty !== null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!product) return;
    setSaving(true);
    setError("");
    try {
      await api.post(`/products/${product.id}/estoque`, {
        type,
        quantity: Number(quantity),
        unitCost: type === "ENTRADA" && unitCost ? Number(unitCost) : undefined,
        reason: reason || undefined,
      });
      toast("Estoque atualizado");
      onChanged();
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível atualizar o estoque."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Estoque · ${product.name}`} description={tracked ? `Agora: ${product.stockQty} unidades` : "Este produto ainda não tem controle de estoque."}>
      <form onSubmit={submit} className="space-y-4">
        {tracked && (
          <div className="inline-flex rounded-lg bg-surface-sunken p-1" role="radiogroup" aria-label="Tipo">
            {(
              [
                ["ENTRADA", "Entrada"],
                ["PERDA", "Perda"],
                ["AJUSTE", "Contagem"],
              ] as const
            ).map(([v, l]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={type === v}
                onClick={() => setType(v)}
                className={`rounded-md px-4 py-1.5 text-sm font-semibold ${type === v ? "bg-surface-raised text-ink shadow-sm" : "text-ink-muted"}`}
              >
                {l}
              </button>
            ))}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label={type === "AJUSTE" ? (tracked ? "Quantidade contada" : "Quantidade em estoque hoje") : "Quantidade"}
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required
            hint={type === "AJUSTE" ? "O sistema registra a diferença." : undefined}
          />
          {type === "ENTRADA" ? (
            <Input label="Custo por unidade (R$)" type="number" min="0" step="0.01" inputMode="decimal" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} hint="Opcional. Permite acompanhar a margem." />
          ) : (
            <Input label="Motivo" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={type === "PERDA" ? "Venceu, quebrou..." : "Contagem do mês"} />
          )}
        </div>
        {error && <p className="text-sm text-bad">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Fechar
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            {tracked ? "Salvar" : "Começar a controlar"}
          </Button>
        </div>
      </form>

      <h3 className="mb-2 mt-6 text-sm font-semibold text-ink">Movimentações</h3>
      {moves === null ? (
        <SkeletonRows rows={3} />
      ) : moves.length === 0 ? (
        <p className="text-sm text-ink-muted">Nenhuma movimentação ainda.</p>
      ) : (
        <ul className="divide-y divide-line-soft rounded-lg border border-line text-sm">
          {moves.map((m) => (
            <li key={m.id} className="flex items-center gap-3 px-3 py-2">
              <span className={`num w-12 font-semibold ${m.quantity > 0 ? "text-ok" : "text-ink"}`}>
                {m.quantity > 0 ? "+" : ""}
                {m.quantity}
              </span>
              <span className="min-w-0 flex-1 truncate text-ink-soft">
                {MOVE_LABELS[m.type]}
                {m.reason ? ` · ${m.reason}` : ""}
              </span>
              <span className="shrink-0 text-xs text-ink-muted">
                {formatDateTime(m.createdAt)}
                {m.userName ? ` · ${m.userName.split(" ")[0]}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

export function ProductsPage() {
  const { toast, confirm } = useFeedback();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [form, setForm] = useState({ name: "", price: "", category: "", track: true, initialStock: "", minStock: "" });
  const [photo, setPhoto] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [stockFor, setStockFor] = useState<Product | null>(null);
  const [onlyLow, setOnlyLow] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  function loadProducts() {
    api.get("/products").then((res) => setProducts(res.data));
  }

  useEffect(loadProducts, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("name", form.name);
      formData.append("price", form.price);
      if (form.category) formData.append("category", form.category);
      if (form.track) {
        formData.append("initialStock", form.initialStock || "0");
        if (form.minStock) formData.append("minStock", form.minStock);
      }
      if (photo) formData.append("photo", photo);
      await api.post("/products", formData, { headers: { "Content-Type": "multipart/form-data" } });
      toast(`${form.name} cadastrado`);
      setForm({ ...form, name: "", price: "", initialStock: "", minStock: "" });
      setPhoto(null);
      if (fileRef.current) fileRef.current.value = "";
      loadProducts();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível cadastrar o produto."), { tone: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(product: Product) {
    const ok = await confirm({
      title: `Remover ${product.name}?`,
      description: "Produtos com vendas registradas são arquivados, preservando nome e preço nas comandas e rachas anteriores.",
      confirmLabel: "Remover",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/products/${product.id}`);
      toast("Produto removido");
      loadProducts();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível remover o produto."), { tone: "error" });
    }
  }

  const low = (products ?? []).filter((p) => p.stockQty !== null && (p.stockQty <= 0 || (p.minStock !== null && p.stockQty <= p.minStock)));
  const shown = onlyLow ? low : products ?? [];

  return (
    <div className="space-y-6">
      <PageHeader title="Produtos e estoque" description="Itens do bar vendidos nas comandas e nas rachas." />

      <Card>
        <CardHeader title="Novo produto" />
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-start">
          <Input ref={nameRef} label="Nome" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Água 500 ml" />
          <Input label="Preço de venda (R$)" required type="number" min="0" step="0.01" inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
          <div>
            <Input label="Categoria" list="product-categories" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Bebidas" />
            <datalist id="product-categories">
              {CATEGORIES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div>
            <label htmlFor="product-photo" className="mb-1.5 block text-[13px] font-medium text-ink-soft">
              Foto (opcional)
            </label>
            <input
              id="product-photo"
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
              className="block h-10 w-full rounded-lg border border-line-strong bg-surface-raised text-sm text-ink-soft file:mr-3 file:h-full file:border-0 file:bg-surface-sunken file:px-3 file:font-semibold file:text-ink"
            />
          </div>
          <div className="flex items-center sm:col-span-2 lg:col-span-1 lg:pt-8">
            <Checkbox label="Controlar estoque" checked={form.track} onChange={(e) => setForm({ ...form, track: e.target.checked })} />
          </div>
          {form.track && (
            <>
              <Input label="Quantidade hoje" type="number" min="0" step="1" inputMode="numeric" value={form.initialStock} onChange={(e) => setForm({ ...form, initialStock: e.target.value })} placeholder="0" />
              <Input label="Avisar quando chegar a" type="number" min="0" step="1" inputMode="numeric" value={form.minStock} onChange={(e) => setForm({ ...form, minStock: e.target.value })} placeholder="Ex.: 6" />
            </>
          )}
          <div className="flex items-end lg:pt-7">
            <Button type="submit" variant="primary" loading={submitting} icon={<Plus className="h-4 w-4" />} className="w-full">
              Adicionar
            </Button>
          </div>
        </form>
      </Card>

      {low.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-warn/40 bg-warn-soft px-4 py-3 text-sm">
          <Boxes className="h-4 w-4 text-warn" />
          <span className="flex-1 text-ink">
            {low.length} {low.length === 1 ? "produto acabando" : "produtos acabando"}: {low.map((p) => p.name).join(", ")}.
          </span>
          <Button size="sm" onClick={() => setOnlyLow((v) => !v)}>
            {onlyLow ? "Ver todos" : "Ver só esses"}
          </Button>
        </div>
      )}

      {products === null ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-48" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <EmptyState
          icon={<Package className="h-5 w-5" />}
          title="Nenhum produto cadastrado"
          description="Cadastre bebidas e alimentos para venda nas comandas e controle de estoque."
          action={
            <Button variant="primary" onClick={() => nameRef.current?.focus()} icon={<Plus className="h-4 w-4" />}>
              Cadastrar o primeiro
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {shown.map((product) => (
            <div key={product.id} className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface-raised">
              <div className="flex h-28 items-center justify-center bg-surface-sunken">
                {product.photoUrl ? (
                  <img src={`${apiBaseUrl}${product.photoUrl}`} alt="" className="h-full w-full object-cover" />
                ) : (
                  <ImageOff className="h-6 w-6 text-ink-faint" aria-label="Sem foto" />
                )}
              </div>
              <div className="flex flex-1 flex-col gap-2 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink">{product.name}</p>
                    <p className="num text-sm text-ink-muted">
                      {formatMoney(product.price)}
                      {product.category ? ` · ${product.category}` : ""}
                    </p>
                  </div>
                  <button
                    onClick={() => handleDelete(product)}
                    aria-label={`Remover ${product.name}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-bad-soft hover:text-bad"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                  {stockBadge(product) ?? <span className="text-xs text-ink-muted">Sem controle</span>}
                  <Button size="sm" variant="ghost" onClick={() => setStockFor(product)}>
                    Estoque
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <StockModal product={stockFor} onClose={() => setStockFor(null)} onChanged={loadProducts} />
    </div>
  );
}
