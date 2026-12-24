import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../lib/api";
import { formatPhone } from "../lib/format";
import { usePublicArena } from "../lib/useArena";
import { PublicShell } from "../components/PublicShell";
import { Skeleton } from "../components/ui/Skeleton";

interface PrivacyInfo {
  arenaName: string;
  contactPhone: string | null;
  privacyEmail: string | null;
  address: string | null;
}

/**
 * The privacy notice players accept before booking online (LGPD art. 9):
 * what the arena collects, why, for how long and how to exercise their rights.
 * It describes only what the system really does.
 */
export function PrivacyPage() {
  const { slug } = useParams<{ slug: string }>();
  const { arenaName, brand } = usePublicArena(slug);
  const [info, setInfo] = useState<PrivacyInfo | null>(null);

  useEffect(() => {
    if (slug) api.get<PrivacyInfo>(`/booking/${slug}/privacy`).then((res) => setInfo(res.data));
  }, [slug]);

  const contacts = info
    ? [info.privacyEmail && `pelo e-mail ${info.privacyEmail}`, info.contactPhone && `pelo WhatsApp ${formatPhone(info.contactPhone)}`, "ou no balcão da arena"]
        .filter(Boolean)
        .join(", ")
    : "";

  return (
    <PublicShell arenaName={arenaName} brand={brand} subtitle="Aviso de privacidade" backTo={`/agendar/${slug}`}>
      {!info ? (
        <div className="space-y-3">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-40" />
        </div>
      ) : (
        <article className="space-y-5 text-[15px] leading-relaxed text-ink-soft [&_h2]:mb-1 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-ink">
          <p>
            Este aviso explica como a <strong className="text-ink">{info.arenaName}</strong> usa os seus dados quando você reserva por esta página. A
            arena é a responsável pelos dados (controladora, na LGPD). O Arena180 é o sistema que ela usa e trata os dados só para isso.
          </p>
          <section>
            <h2>Quais dados</h2>
            <p>Seu nome e celular, os horários que você reserva, os pagamentos feitos na arena e as faltas marcadas pela equipe.</p>
          </section>
          <section>
            <h2>Para quê</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Guardar e confirmar a sua reserva, e falar com você sobre ela.</li>
              <li>Controlar o que foi pago e o que está em aberto.</li>
              <li>Pedir sinal antecipado de quem falta sem avisar, se a arena usar essa regra.</li>
              <li>Mandar lembretes e avisos pelo WhatsApp, sempre por alguém da equipe. Você pode pedir para não receber.</li>
            </ul>
            <p className="mt-2">Seus dados não são vendidos nem usados para propaganda de terceiros.</p>
          </section>
          <section>
            <h2>Quem vê</h2>
            <p>
              Só a equipe da arena, cada pessoa com o acesso do seu cargo. No telão da recepção aparece apenas o primeiro nome e a inicial do
              sobrenome de quem está jogando.
            </p>
          </section>
          <section>
            <h2>Por quanto tempo</h2>
            <p>
              Enquanto você for cliente da arena. Quando você pedir, o seu nome e celular são apagados das reservas, e ficam só a data e o valor de
              cada jogo, que a arena precisa manter nas contas dela.
            </p>
          </section>
          <section>
            <h2>Seus direitos</h2>
            <p>
              Você pode pedir uma cópia dos seus dados, corrigir o que estiver errado ou pedir que sejam apagados. Entre em contato com a arena {contacts}.
            </p>
          </section>
          {info.address && <p className="text-sm text-ink-muted">{info.address}</p>}
        </article>
      )}
    </PublicShell>
  );
}
