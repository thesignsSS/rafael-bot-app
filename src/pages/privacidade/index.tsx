import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { COMPANY } from '../../lib/company'

const UPDATED_AT = '2 de janeiro de 2027'

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6 space-y-3">
      <h2 className="text-headline-md font-semibold text-on-surface">{title}</h2>
      {children}
    </section>
  )
}

function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-2 pl-5">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  )
}

function WhatsAppLink() {
  return (
    <a href={COMPANY.whatsappUrl} target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">
      {COMPANY.phone}
    </a>
  )
}

/** Página pública (abre sem login): a Meta pede este endereço, e o da exclusão de dados (#exclusao-de-dados). */
export default function PrivacidadePage() {
  useDocumentTitle('Política de Privacidade | Effectus')

  return (
    <div className="min-h-screen px-4 py-8 text-body-md text-on-surface-variant sm:py-12">
      <main className="mx-auto max-w-3xl space-y-8 rounded-2xl border border-outline-variant bg-surface-container-lowest p-6 sm:p-10">
        <header className="space-y-3">
          <Link to="/" className="block text-label-md font-semibold text-primary hover:underline">
            Ir para o site da Effectus
          </Link>
          <h1 className="text-headline-xl font-semibold text-on-surface">Política de Privacidade</h1>
          <p className="text-body-sm">Atualizada em {UPDATED_AT}</p>
          <p>
            Esta página explica quais dados pessoais a Effectus usa, para quê, com quem compartilha e como você pode
            pedir acesso, correção ou exclusão.
          </p>
        </header>

        <Section id="quem-somos" title="Quem somos">
          <p>
            A Effectus é correspondente bancário e presta serviços de apoio ao financiamento imobiliário. O site
            effectuscb.com é usado pela nossa equipe e por corretores parceiros.
          </p>
          <dl className="grid gap-x-4 gap-y-2 rounded-xl bg-surface-container-low p-4 text-body-sm sm:grid-cols-[130px_1fr]">
            <dt className="font-semibold">Razão social</dt>
            <dd className="text-on-surface">{COMPANY.legalName}</dd>
            <dt className="font-semibold">CNPJ</dt>
            <dd className="text-on-surface">{COMPANY.cnpj}</dd>
            <dt className="font-semibold">Endereço</dt>
            <dd className="text-on-surface">{COMPANY.address}</dd>
            <dt className="font-semibold">WhatsApp</dt>
            <dd>
              <WhatsAppLink />
            </dd>
          </dl>
        </Section>

        <Section id="dados" title="Quais dados usamos">
          <List
            items={[
              <>
                <strong>De quem usa o site (equipe e corretores):</strong> nome, e-mail, telefone, dados do perfil e
                registros de uso, como data de acesso, endereço IP e ações feitas no sistema.
              </>,
              <>
                <strong>De clientes do financiamento:</strong> nome, CPF, documentos de identificação, estado civil,
                endereço, contatos, profissão, comprovantes de renda e de residência, FGTS, dados do cônjuge ou do
                segundo proponente e dados do imóvel.
              </>,
              <>
                <strong>De imóveis anunciados:</strong> endereço, preço, características, fotos e CRECI do
                responsável.
              </>,
            ]}
          />
          <p>
            Os dados são informados por você, pelo corretor que acompanha a proposta ou obtidos em consultas
            necessárias ao serviço, como certidões e a situação da proposta no banco.
          </p>
        </Section>

        <Section id="finalidades" title="Para que usamos">
          <List
            items={[
              'Montar, conferir e acompanhar a proposta de financiamento.',
              'Avisar sobre pendências, documentos e mudanças de etapa.',
              'Emitir documentos ligados à compra do imóvel, como o requerimento de ITBI.',
              'Cumprir obrigações legais e regras do banco.',
              'Proteger o sistema contra acesso indevido e corrigir falhas.',
              'Divulgar os imóveis cadastrados, quando o usuário pedir.',
            ]}
          />
          <p>
            Tratamos esses dados para executar o serviço contratado ou solicitado, cumprir obrigações legais, atender
            a interesses legítimos, como a segurança do sistema, e, quando necessário, com o seu consentimento.
          </p>
        </Section>

        <Section id="compartilhamento" title="Com quem compartilhamos">
          <p>A Effectus não vende dados pessoais. Compartilhamos só o necessário com:</p>
          <List
            items={[
              'O banco que analisa o financiamento.',
              'O corretor responsável pela proposta e as pessoas autorizadas por ele no sistema.',
              'Cartórios, prefeituras e órgãos públicos, quando a compra do imóvel exige.',
              'Empresas que prestam serviços de tecnologia para nós: hospedagem, banco de dados, envio de mensagens e e-mails, consulta de certidões e inteligência artificial.',
              'Autoridades, quando a lei obriga.',
            ]}
          />
          <p>
            Alguns desses fornecedores de tecnologia podem guardar ou processar dados fora do Brasil.
          </p>
        </Section>

        <Section id="inteligencia-artificial" title="Uso de inteligência artificial">
          <p>
            Usamos inteligência artificial para ler os documentos anexados, preencher campos e apontar o que falta.
            Usamos esses serviços com a opção de não guardar o conteúdo enviado. A aprovação do financiamento é
            decidida pelo banco, não pela inteligência artificial. Se achar que um dado foi lido errado, você pode
            pedir a revisão por uma pessoa.
          </p>
        </Section>

        <Section id="facebook-instagram" title="Conexão com Facebook e Instagram">
          <p>
            Estamos preparando uma função para o usuário criar anúncios de imóveis pelo site. Ela só funciona se o
            próprio usuário conectar a conta dele e autorizar. Com a autorização, a Effectus poderá acessar:
          </p>
          <List
            items={[
              'Nome e identificação da conta conectada.',
              'As Páginas, os perfis do Instagram e as contas de anúncios que o usuário escolher.',
              'As campanhas criadas pelo site e os resultados delas.',
              'Os contatos enviados por interessados nos formulários desses anúncios.',
            ]}
          />
          <p>
            Esses dados servem apenas para criar os anúncios, mostrar os resultados e entregar os contatos ao
            responsável pelo anúncio. Não recebemos a senha do Facebook nem os dados do cartão. O usuário pode
            desconectar a qualquer momento nas configurações do Facebook, em Integrações comerciais.
          </p>
        </Section>

        <Section id="guarda" title="Por quanto tempo guardamos">
          <p>
            Guardamos os dados enquanto forem necessários para o serviço, para cumprir obrigações legais e do banco e
            para a defesa de direitos. Você pode pedir a exclusão a qualquer momento; se a lei nos obrigar a manter
            alguma informação, explicamos qual e por quê.
          </p>
        </Section>

        <Section id="seguranca" title="Como protegemos">
          <p>
            O site usa conexão criptografada, exige login e limita o que cada pessoa pode ver conforme a função dela.
            Também registramos tentativas de acesso indevido. Nenhum sistema é totalmente livre de riscos; se houver
            um incidente que possa causar dano relevante, avisaremos as pessoas afetadas e a ANPD, como manda a lei.
          </p>
        </Section>

        <Section id="navegador" title="Dados guardados no seu navegador">
          <p>
            Guardamos no navegador apenas o que o site precisa para funcionar: a sua sessão, as suas preferências e
            rascunhos de proposta. Não usamos cookies de publicidade nem de rastreamento.
          </p>
        </Section>

        <Section id="direitos" title="Seus direitos">
          <p>
            A Lei Geral de Proteção de Dados (Lei 13.709/2018) permite que você peça a confirmação de que usamos seus
            dados, o acesso a eles, a correção, a portabilidade, a exclusão, informações sobre o compartilhamento e a
            retirada do consentimento. Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).
          </p>
        </Section>

        <Section id="exclusao-de-dados" title="Como pedir a exclusão dos seus dados">
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              Envie uma mensagem para o nosso WhatsApp, <WhatsAppLink />, com o assunto “Exclusão de dados”.
            </li>
            <li>Informe seu nome completo e se você é cliente, corretor ou se conectou uma conta do Facebook.</li>
            <li>Vamos confirmar a sua identidade antes de atender, para proteger os seus dados.</li>
            <li>Depois, avisamos o que foi apagado e o que a lei nos obriga a manter, com o motivo.</li>
          </ol>
          <p>O mesmo canal vale para qualquer dúvida ou pedido sobre privacidade.</p>
        </Section>

        <Section id="mudancas" title="Mudanças nesta política">
          <p>
            Podemos atualizar este texto quando o serviço ou a lei mudar. A data da última atualização fica no início
            da página.
          </p>
        </Section>
      </main>
    </div>
  )
}
