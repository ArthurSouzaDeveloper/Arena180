import { FormEvent, useEffect, useRef, useState } from "react";
import { ImageOff, Package, Plus, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { Product } from "../types";
import { errorMessage, formatMoney } from "../lib/format";
import { PageHeader } from "../components/ui/PageHeader";
import { Card, CardHeader } from "../components/ui/Card";
import { Input } from "../components/ui/Field";
import { Button } from "../components/ui/Button";
import { Skeleton } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { useFeedback } from "../context/FeedbackContext";

const apiBaseUrl = (import.meta.env.VITE_API_URL ?? "http://localhost:4000/api").replace(/\/api\/?$/, "");

export function ProductsPage() {
  const { toast, confirm } = useFeedback();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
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
      formData.append("name", name);
      formData.append("price", price);
      if (photo) formData.append("photo", photo);
      await api.post("/products", formData, { headers: { "Content-Type": "multipart/form-data" } });
      toast(`${name} cadastrado`);
      setName("");
      setPrice("");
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
      description: "As rachas antigas continuam com o nome e o preço do produto.",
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

  return (
    <div className="space-y-6">
      <PageHeader title="Produtos" description="Itens do bar que entram no consumo das rachas." />

      <Card>
        <CardHeader title="Novo produto" />
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr_2fr_auto] sm:items-end">
          <Input ref={nameRef} label="Nome" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Água 500 ml" />
          <Input label="Preço (R$)" required type="number" min="0" step="0.01" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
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
          <Button type="submit" variant="primary" loading={submitting} icon={<Plus className="h-4 w-4" />}>
            Adicionar
          </Button>
        </form>
      </Card>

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
          description="Cadastre bebidas e lanches do bar para lançar o consumo na hora de fechar a racha."
          action={
            <Button variant="primary" onClick={() => nameRef.current?.focus()} icon={<Plus className="h-4 w-4" />}>
              Cadastrar o primeiro
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {products.map((product) => (
            <div key={product.id} className="overflow-hidden rounded-xl border border-line bg-surface-raised">
              <div className="flex h-32 items-center justify-center bg-surface-sunken">
                {product.photoUrl ? (
                  <img src={`${apiBaseUrl}${product.photoUrl}`} alt="" className="h-full w-full object-cover" />
                ) : (
                  <ImageOff className="h-6 w-6 text-ink-faint" aria-label="Sem foto" />
                )}
              </div>
              <div className="flex items-start justify-between gap-2 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">{product.name}</p>
                  <p className="num text-sm text-ink-muted">{formatMoney(product.price)}</p>
                </div>
                <button
                  onClick={() => handleDelete(product)}
                  aria-label={`Remover ${product.name}`}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-bad-soft hover:text-bad"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
