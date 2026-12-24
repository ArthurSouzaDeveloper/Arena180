import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { History, Plus } from "lucide-react";
import { api } from "../lib/api";
import { Racha } from "../types";
import { formatMoney } from "../lib/format";
import { PageHeader } from "../components/ui/PageHeader";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { SkeletonRows } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";

const dateFormatter = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

export function RachaHistoryPage() {
  const [rachas, setRachas] = useState<Racha[] | null>(null);

  useEffect(() => {
    api.get("/rachas").then((res) => setRachas(res.data));
  }, []);

  const newButton = (
    <Link to="/rachas/nova">
      <Button variant="primary" icon={<Plus className="h-4 w-4" />}>
        Nova racha
      </Button>
    </Link>
  );

  return (
    <div>
      <PageHeader title="Histórico de rachas" description="Contas encerradas, com quadra, consumo e valor por jogador." actions={newButton} />
      {rachas === null ? (
        <Card>
          <SkeletonRows />
        </Card>
      ) : rachas.length === 0 ? (
        <EmptyState
          icon={<History className="h-5 w-5" />}
          title="Nenhuma racha fechada ainda"
          description="Utilize a calculadora de racha para dividir a conta do grupo. Ela soma quadra e consumo e calcula o valor por jogador."
          action={newButton}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface-raised">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="bg-surface-sunken text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">
                <th scope="col" className="px-4 py-3">Data</th>
                <th scope="col" className="px-4 py-3">Jogadores</th>
                <th scope="col" className="px-4 py-3">Itens</th>
                <th scope="col" className="px-4 py-3 text-right">Total</th>
                <th scope="col" className="px-4 py-3 text-right">Por jogador</th>
              </tr>
            </thead>
            <tbody>
              {rachas.map((racha) => (
                <tr key={racha.id} className="border-t border-line-soft">
                  <td className="num px-4 py-3">{dateFormatter.format(new Date(racha.playedAt))}</td>
                  <td className="num px-4 py-3">{racha.playersCount}</td>
                  <td className="px-4 py-3 text-ink-muted">
                    {racha.items.length === 0 ? "Só quadra" : racha.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}
                  </td>
                  <td className="num px-4 py-3 text-right">{formatMoney(racha.totalValue)}</td>
                  <td className="num px-4 py-3 text-right font-semibold text-ink">{formatMoney(racha.valuePerHead)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
