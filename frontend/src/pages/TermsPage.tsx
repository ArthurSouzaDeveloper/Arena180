import { Link } from "react-router-dom";

/**
 * Plain-language terms of use for arenas. It states only what the product
 * does today; the business owner should have it reviewed before launch.
 */
export function TermsPage() {
  return (
    <div className="force-light min-h-screen bg-surface text-ink">
      <header className="bg-navy text-white">
        <div className="mx-auto flex max-w-2xl items-center gap-2.5 px-5 py-5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#2F6BFF] text-sm font-extrabold">180</span>
          <span className="text-lg font-bold">Arena180 · Termos de uso</span>
        </div>
      </header>
      <article className="mx-auto max-w-2xl space-y-5 px-5 py-8 text-[15px] leading-relaxed text-ink-soft [&_h2]:mb-1 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-ink">
        <section>
          <h2>O serviço</h2>
          <p>O Arena180 é um sistema para a arena organizar a agenda, as reservas, os clientes, o bar, o caixa e o financeiro, e receber reservas pela internet.</p>
        </section>
        <section>
          <h2>Teste e mensalidade</h2>
          <p>
            A arena pode usar o sistema de graça durante o período de teste. Depois, paga a mensalidade informada no cadastro. Se a mensalidade
            atrasar mais de 7 dias, a arena continua vendo e exportando os dados, mas não consegue fazer alterações, e as reservas online ficam
            pausadas até o pagamento ser registrado.
          </p>
        </section>
        <section>
          <h2>Os dados dos clientes da arena</h2>
          <p>
            A arena é a responsável pelos dados dos seus clientes (controladora, na LGPD), e o Arena180 trata esses dados só para prestar o serviço
            (operador). A arena deve cadastrar só pessoas que deram os dados a ela e atender os pedidos de cópia, correção e exclusão. O sistema
            tem as ferramentas para isso na ficha de cada cliente.
          </p>
        </section>
        <section>
          <h2>Acesso e segurança</h2>
          <p>Cada pessoa da equipe entra com o próprio e-mail e senha. A arena é responsável por quem ela convida e pelo que cada um faz no sistema, que fica registrado.</p>
        </section>
        <section>
          <h2>Cancelamento</h2>
          <p>A arena pode parar de usar quando quiser. Antes de sair, pode exportar os dados dos clientes.</p>
        </section>
        <p>
          <Link to="/cadastro" className="font-semibold text-brand underline">
            Voltar para o cadastro
          </Link>
        </p>
      </article>
    </div>
  );
}
