import Link from 'next/link';
import { LEGAL_INFO } from '@/lib/legal';

export const metadata = {
  title: 'Termos de Uso | Goverdoc Pro',
  description: 'Condições de uso do portal Goverdoc Pro de governança de documentos clínicos.',
};

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-bold text-[var(--foreground)]">{title}</h2>
      <div className="text-sm leading-relaxed text-[#465B5E] space-y-2">{children}</div>
    </section>
  );
}

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[var(--canvas-bg)] text-[var(--foreground)]">
      <div className="max-w-3xl mx-auto px-5 py-10 sm:py-14">
        <header className="space-y-3 pb-6 border-b border-[var(--border-subtle)]">
          <Link
            href="/connect"
            className="text-xs font-semibold text-[#0F4C52] hover:underline"
          >
            ← Voltar ao portal
          </Link>
          <h1 className="text-2xl font-extrabold tracking-tight">Termos de Uso</h1>
          <p className="text-sm text-[var(--muted)]">
            Goverdoc Pro · Governança de documentos clínicos · Última atualização:{' '}
            {LEGAL_INFO.lastUpdated}
          </p>
        </header>

        <div className="py-8 space-y-7">
          <Section title="1. Objeto">
            <p>
              Estes Termos regulam o uso do portal Goverdoc Pro, destinado à governança de
              documentos clínicos (prontuários) do hospital contratante: catálogo e
              versionamento de documentos, migração do Editor 2.0 para o 3.0, auditoria de
              similaridade, linhagem de documentos e dependências de BI. Ao acessar o
              portal, o usuário concorda com estes Termos e com a Política de Privacidade.
            </p>
          </Section>

          <Section title="2. Acesso e contas">
            <p>
              O acesso é pessoal e intransferível, mediante e-mail/usuário e senha. Senhas
              temporárias atribuídas pelo administrador ou geradas na implantação inicial
              devem ser trocadas no primeiro login. O usuário é responsável por manter sua
              senha em sigilo e por todas as ações realizadas com sua conta. Contas de
              demonstração (sandbox) operam somente com dados fictícios e não acessam
              bases de produção. O administrador do hospital pode criar, suspender ou
              remover contas.
            </p>
          </Section>

          <Section title="3. Uso aceitável">
            <p>
              O portal deve ser usado exclusivamente para as finalidades de governança
              documental do hospital contratante. É vedado tentar acessar dados, contas ou
              ambientes sem autorização, extrair dados em massa fora das funções de
              exportação do próprio portal, contornar controles de acesso ou auditoria, ou
              usar o portal para qualquer finalidade ilícita. A revelação de texto clínico
              na auditoria de similaridade exige justificativa registrada e está sujeita a
              log de auditoria.
            </p>
          </Section>

          <Section title="4. Dados e confidencialidade">
            <p>
              Os documentos e dados exibidos no portal são confidenciais e pertencem ao
              hospital contratante. O usuário deve tratar as informações acessadas com
              sigilo profissional, em conformidade com a LGPD, com o Código de Ética da
              sua profissão e com as normas internas do hospital. O tratamento de dados
              pessoais no portal é detalhado na Política de Privacidade.
            </p>
          </Section>

          <Section title="5. Disponibilidade">
            <p>
              O portal é disponibilizado como serviço contínuo, sem garantia de
              disponibilidade ininterrupta. Manutenções, atualizações e indisponibilidades
              de infraestrutura podem ocorrer; sempre que possível, serão comunicadas com
              antecedência. As consultas ao banco de dados são somente leitura, exceto a
              gravação na tabela de auditoria.
            </p>
          </Section>

          <Section title="6. Limitação de responsabilidade">
            <p>
              O Goverdoc Pro é uma ferramenta de apoio à governança documental e não
              substitui o julgamento clínico ou administrativo dos profissionais do
              hospital. As informações exibidas dependem da qualidade dos dados
              registrados nas bases Oracle do hospital contratante. O operador do portal
              não se responsabiliza por decisões tomadas exclusivamente com base nos
              painéis e relatórios exibidos.
            </p>
          </Section>

          <Section title="7. Alterações dos Termos">
            <p>
              Estes Termos podem ser atualizados para refletir mudanças legais ou
              operacionais. A versão vigente é sempre a publicada nesta página, com a data
              da última atualização indicada no topo. O uso continuado do portal após uma
              alteração constitui aceitação dos novos Termos.
            </p>
          </Section>

          <Section title="8. Contato">
            <p>
              Dúvidas sobre estes Termos ou sobre privacidade devem ser encaminhadas ao
              encarregado:{' '}
              <a
                href={`mailto:${LEGAL_INFO.dpoEmail}`}
                className="font-semibold text-[#0F4C52] hover:underline"
              >
                {LEGAL_INFO.dpoEmail}
              </a>
              .
            </p>
          </Section>
        </div>

        <footer className="pt-6 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
          <span>Goverdoc Pro · Governança de documentos clínicos</span>
          <span className="flex items-center gap-3">
            <Link
              href="/privacidade"
              className="font-semibold text-[#0F4C52] hover:underline"
            >
              Política de Privacidade
            </Link>
            <Link href="/connect" className="font-semibold text-[#0F4C52] hover:underline">
              Entrar no portal
            </Link>
          </span>
        </footer>
      </div>
    </div>
  );
}
