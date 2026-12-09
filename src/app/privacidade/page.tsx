import Link from 'next/link';
import { LEGAL_INFO } from '@/lib/legal';

export const metadata = {
  title: 'Política de Privacidade | Goverdoc Pro',
  description:
    'Como o Goverdoc Pro trata dados pessoais e dados de saúde, com base na LGPD (Lei 13.709/2018).',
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

export default function PrivacyPage() {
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
          <h1 className="text-2xl font-extrabold tracking-tight">Política de Privacidade</h1>
          <p className="text-sm text-[var(--muted)]">
            Goverdoc Pro · Governança de documentos clínicos · Última atualização:{' '}
            {LEGAL_INFO.lastUpdated}
          </p>
        </header>

        <div className="py-8 space-y-7">
          <Section title="1. Quem somos">
            <p>
              O Goverdoc Pro é um portal de governança de documentos clínicos (prontuários)
              que opera sobre as bases Oracle DBAMV/MV do hospital contratante. O hospital
              contratante é o <strong>controlador</strong> dos dados pessoais tratados no
              portal; o Goverdoc Pro atua como <strong>operador</strong>, tratando os dados
              somente conforme as instruções do controlador e as finalidades descritas
              nesta política, nos termos da Lei Geral de Proteção de Dados (Lei
              13.709/2018 — LGPD).
            </p>
          </Section>

          <Section title="2. Quais dados tratamos">
            <p>
              O portal trata, por padrão, apenas <strong>metadados</strong> de documentos
              clínicos — código do documento, versão, autor, datas, unidade hospitalar e
              editor (2.0/3.0) — e dados de acesso: nome, e-mail corporativo, usuário,
              perfil (ADMIN/ANALISTA) e registros de autenticação.
            </p>
            <p>
              O <strong>texto clínico</strong> dos documentos (conteúdo do prontuário) só é
              exibido quando um usuário autorizado solicita a revelação para auditoria de
              similaridade e informa uma justificativa. Cada revelação é registrada no log
              de auditoria com quem revelou, quando e com qual motivo. Não há exibição de
              texto clínico sem justificativa registrada.
            </p>
            <p>
              As credenciais de conexão Oracle cadastradas por administradores são
              armazenadas criptografadas (AES-256-GCM). No ambiente de demonstração
              (sandbox), todos os dados são fictícios e isolados das bases de produção.
            </p>
          </Section>

          <Section title="3. Base legal e finalidades">
            <p>
              Os dados são tratados para governança de documentos clínicos: catálogo e
              versionamento de documentos, migração do Editor 2.0 para o 3.0, auditoria de
              similaridade (detecção de cópia e cola), linhagem de documentos e controle de
              acesso. As bases legais (LGPD, arts. 7º e 11) são a execução do contrato de
              prestação de serviços, o cumprimento de obrigação legal ou regulatória
              aplicável à guarda de documentos de saúde e prontuários, a tutela da saúde e
              o legítimo interesse em segurança da informação e auditoria.
            </p>
            <p>
              Dados de saúde são dados pessoais sensíveis (art. 11 da LGPD) e são tratados
              somente nas hipóteses previstas em lei, com acesso restrito a usuários
              autorizados do hospital contratante.
            </p>
          </Section>

          <Section title="4. Retenção e eliminação">
            <p>
              Metadados de documentos e registros de auditoria são mantidos enquanto a
              conta ou o contrato estiver ativo e pelo prazo legal aplicável à guarda de
              documentos de saúde e prontuários. Registros de acesso e de revelação de
              texto clínico são mantidos para fins de auditoria e responsabilização. Após o
              término dos prazos legais, os dados são eliminados ou anonimizados. A
              eliminação antecipada pode ser solicitada ao encarregado, observados os
              prazos legais de guarda obrigatória.
            </p>
          </Section>

          <Section title="5. Segurança">
            <p>
              O acesso ao portal exige e-mail/usuário e senha, com troca obrigatória de
              senhas temporárias no primeiro login. As sessões usam tokens assinados
              (HMAC) com validade de 24 horas. As consultas ao banco de dados são somente
              leitura, exceto a gravação na tabela de auditoria. O acesso é controlado por
              perfis (RBAC: ADMIN/ANALISTA) e as ações sensíveis — como a revelação de
              texto clínico — são registradas em log de auditoria.
            </p>
          </Section>

          <Section title="6. Compartilhamento">
            <p>
              Não vendemos nem compartilhamos dados pessoais com terceiros para fins de
              marketing. O acesso é restrito aos usuários autorizados do hospital
              contratante e, quando necessário à operação, a prestadores de infraestrutura
              sob contrato e com obrigação de confidencialidade.
            </p>
          </Section>

          <Section title="7. Direitos do titular">
            <p>
              Nos termos do art. 18 da LGPD, o titular pode solicitar confirmação da
              existência de tratamento, acesso aos dados, correção de dados incompletos ou
              desatualizados, anonimização, bloqueio ou eliminação de dados desnecessários,
              portabilidade, informação sobre compartilhamento e revogação de consentimento
              quando aplicável. As solicitações devem ser encaminhadas ao encarregado
              indicado abaixo e serão respondidas nos prazos legais.
            </p>
          </Section>

          <Section title="8. Encarregado (DPO)">
            <p>
              {LEGAL_INFO.dpoName} — e-mail:{' '}
              <a
                href={`mailto:${LEGAL_INFO.dpoEmail}`}
                className="font-semibold text-[#0F4C52] hover:underline"
              >
                {LEGAL_INFO.dpoEmail}
              </a>
            </p>
          </Section>

          <Section title="9. Alterações desta política">
            <p>
              Esta política pode ser atualizada para refletir mudanças legais ou
              operacionais. A versão vigente é sempre a publicada nesta página, com a data
              da última atualização indicada no topo.
            </p>
          </Section>
        </div>

        <footer className="pt-6 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
          <span>Goverdoc Pro · Governança de documentos clínicos</span>
          <span className="flex items-center gap-3">
            <Link href="/termos" className="font-semibold text-[#0F4C52] hover:underline">
              Termos de Uso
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
