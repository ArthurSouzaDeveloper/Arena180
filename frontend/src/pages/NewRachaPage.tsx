import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Minus, Plus, Package } from "lucide-react";
import { api } from "../lib/api";
import { Product } from "../types";
import { errorMessage, formatMoney } from "../lib/format";
import { PageHeader } from "../components/ui/PageHeader";
import { Card, CardHeader } from "../components/ui/Card";
import { Input } from "../components/ui/Field";
import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { Skeleton } from "../components/ui/Skeleton";
import { useFeedback } from "../context/FeedbackContext";

export function NewRachaPage() {
  const navigate = useNavigate();
  const { toast } = useFeedback();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [courtValue, setCourtValue] = useState("");
  const [playersCount, setPlayersCount] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api.get("/products").then((res) => setProducts(res.data));
  }, []);

  const lines = useMemo(
    () =>
      (products ?? [])
        .filter((product) => (quantities[product.id] ?? 0) > 0)
        .map((product) => ({ productId: product.id, name: product.name, unitPrice: Number(product.price), quantity: quantities[product.id] })),
    [products, quantities],
  );

  const itemsTotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const courtValueNumber = Number(courtValue || 0);
  const playersCountNumber = Number(playersCount || 0);
  const totalValue = courtValueNumber + itemsTotal;
  const valuePerHead = playersCountNumber > 0 ? totalValue / playersCountNumber : 0;

  function setQuantity(productId: string, quantity: number) {
    setQuantities((prev) => ({ ...prev, [productId]: Math.max(0, quantity) }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    try {
      await api.post("/rachas", { courtValue: courtValueNumber, playersCount: playersCountNumber, items: lines });
      toast(`Racha fechada: ${formatMoney(valuePerHead)} por jogador`);
      navigate("/rachas");
    } catch (err) {
      toast(errorMessage(err, "Não foi possível fechar a racha."), { tone: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PageHeader title="Nova racha" description="Soma da quadra e do consumo do grupo, com o valor devido por jogador." />

      <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Jogo" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Valor da quadra (R$)" required type="number" min="0" step="0.01" inputMode="decimal" value={courtValue} onChange={(e) => setCourtValue(e.target.value)} />
              <Input label="Número de jogadores" required type="number" min="1" step="1" inputMode="numeric" value={playersCount} onChange={(e) => setPlayersCount(e.target.value)} />
            </div>
          </Card>

          <Card>
            <CardHeader title="Consumo do grupo" description="Adicione cada item consumido." />
            {products === null ? (
              <div className="space-y-2">
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
              </div>
            ) : products.length === 0 ? (
              <EmptyState
                icon={<Package className="h-5 w-5" />}
                title="Nenhum produto cadastrado"
                description="Sem produtos cadastrados, a racha divide apenas o valor da quadra."
                action={
                  <Link to="/produtos">
                    <Button size="sm">Cadastrar produtos</Button>
                  </Link>
                }
              />
            ) : (
              <ul className="divide-y divide-line-soft">
                {products.map((product) => {
                  const qty = quantities[product.id] ?? 0;
                  return (
                    <li key={product.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">{product.name}</p>
                        <p className="num text-xs text-ink-muted">{formatMoney(product.price)}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setQuantity(product.id, qty - 1)}
                          disabled={qty === 0}
                          aria-label={`Menos ${product.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-line-strong text-ink-soft disabled:opacity-40"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="num w-8 text-center text-sm font-semibold" aria-live="polite">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => setQuantity(product.id, qty + 1)}
                          aria-label={`Mais ${product.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-line-strong text-ink-soft hover:bg-surface-sunken"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <Card className="h-fit lg:sticky lg:top-24">
          <CardHeader title="Resumo" />
          <dl className="num space-y-2 text-sm">
            <div className="flex justify-between text-ink-soft">
              <dt>Quadra</dt>
              <dd>{formatMoney(courtValueNumber)}</dd>
            </div>
            <div className="flex justify-between text-ink-soft">
              <dt>Consumo</dt>
              <dd>{formatMoney(itemsTotal)}</dd>
            </div>
            <div className="flex justify-between border-t border-line pt-2 font-semibold text-ink">
              <dt>Total</dt>
              <dd>{formatMoney(totalValue)}</dd>
            </div>
          </dl>
          <div className="mt-4 rounded-lg bg-brand-soft p-4">
            <p className="text-[13px] font-medium text-brand">Cada jogador paga</p>
            <p className="num mt-0.5 text-[28px] font-bold tracking-tight text-ink">{formatMoney(valuePerHead)}</p>
          </div>
          <Button type="submit" variant="primary" loading={submitting} className="mt-4 w-full">
            Fechar racha
          </Button>
        </Card>
      </form>
    </div>
  );
}
