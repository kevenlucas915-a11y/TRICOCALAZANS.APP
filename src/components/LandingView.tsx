import React, { useEffect, useRef } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  ClipboardList,
  FileText,
  GitCompareArrows,
  HeartHandshake,
  ScanSearch,
  Sparkles,
  UserRoundPlus
} from 'lucide-react';
import { useConfigPlanos } from '../services/configPlanosService';
import { PLANOS_CONFIGURAVEIS, PlanoIdConfiguravel } from '../config/configPlanosBase';

/**
 * Página pública de vendas do TricoCalazans (rota inicial para quem
 * chega pelo link sem estar logado). Direção visual aprovada pelo
 * Keven em 2026-12-24 a partir de duas referências: estrutura limpa
 * tipo Drime (hero, blocos alternados, cards, FAQ, CTA) e clima
 * editorial do pin RelayPulse (hero verde-petróleo escuro, seção
 * creme, prova flutuando na transição, bento grid, pílulas).
 * Preços e limites leem a configuração do admin (configuracoes_planos).
 */

interface LandingViewProps {
  onEntrar: () => void;
  onCriarConta: () => void;
}


/** Revela o bloco ao entrar na tela rolando: sobe suave com fade, uma vez só. */
function Reveal({
  children,
  atraso = 0,
  className = ''
}: {
  children: React.ReactNode;
  atraso?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const elemento = ref.current;
    if (!elemento) return;
    const observador = new IntersectionObserver(
      (entradas) => {
        entradas.forEach((entrada) => {
          if (entrada.isIntersecting) {
            elemento.classList.add('revelado');
            observador.disconnect();
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );
    observador.observe(elemento);
    return () => observador.disconnect();
  }, []);

  return (
    <div ref={ref} className={`revelar ${className}`} style={{ transitionDelay: `${atraso}ms` }}>
      {children}
    </div>
  );
}

const ESTILOS_ANIMACAO = `
  .revelar { opacity: 0; transform: translateY(28px); transition: opacity .8s cubic-bezier(.22,.61,.21,1), transform .8s cubic-bezier(.22,.61,.21,1); will-change: opacity, transform; }
  .revelar.revelado { opacity: 1; transform: translateY(0); }
  @keyframes subirHero { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: translateY(0); } }
  .hero-entra { opacity: 0; animation: subirHero .9s cubic-bezier(.22,.61,.21,1) forwards; }
  @keyframes flutuar { 0%, 100% { transform: translateY(0) rotate(var(--giro, 0deg)); } 50% { transform: translateY(-8px) rotate(var(--giro, 0deg)); } }
  .flutuante { animation: flutuar 5s ease-in-out infinite; }
  .flutuante-lento { animation: flutuar 7s ease-in-out infinite; }
  @media (prefers-reduced-motion: reduce) {
    .revelar, .hero-entra { opacity: 1 !important; transform: none !important; transition: none !important; animation: none !important; }
    .flutuante, .flutuante-lento { animation: none !important; }
  }
`;

const formatarPreco = (valor: number) =>
  valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const PASSOS = [
  {
    icone: UserRoundPlus,
    titulo: 'Cadastre a paciente',
    texto: 'Prontuário digital completo, sem ficha de papel e sem foto perdida na galeria do celular.'
  },
  {
    icone: ClipboardList,
    titulo: 'Faça a anamnese',
    texto: 'Questionário clínico guiado, com histórico, queixas e registro fotográfico padronizado.'
  },
  {
    icone: ScanSearch,
    titulo: 'Analise na bancada',
    texto: 'Marcação e contagem de fios e folículos sobre a imagem do tricoscópio, com métricas por região.'
  },
  {
    icone: FileText,
    titulo: 'Entregue o laudo',
    texto: 'PDF profissional com a logo da sua clínica, pronto para enviar ou imprimir na hora.'
  }
];

const RECURSOS = [
  {
    icone: GitCompareArrows,
    titulo: 'Comparador antes e depois',
    texto: 'Coloque duas sessões lado a lado e mostre a evolução do tratamento com imagem, não com promessa.',
    destaque: true
  },
  {
    icone: BookOpen,
    titulo: 'Atlas Clínico',
    texto: 'Biblioteca de casos e achados para consultar durante o atendimento e embasar a conduta.'
  },
  {
    icone: HeartHandshake,
    titulo: 'Portal da paciente',
    texto: 'A paciente acompanha o próprio tratamento por um link, sem precisar instalar nada.'
  },
  {
    icone: CalendarDays,
    titulo: 'Agenda integrada',
    texto: 'Consultas e retornos organizados junto do prontuário, sem planilha paralela.'
  },
  {
    icone: Sparkles,
    titulo: 'Exames com apoio de IA',
    texto: 'Leitura assistida dos exames para acelerar a análise, sempre com a sua revisão final.'
  }
];

const PERGUNTAS = [
  {
    pergunta: 'Preciso instalar alguma coisa?',
    resposta:
      'Não. O TricoCalazans roda no navegador do celular, tablet ou computador. Você cria a conta, entra e já começa a atender.'
  },
  {
    pergunta: 'O laudo sai com a identidade da minha clínica?',
    resposta:
      'Sim. Você cadastra a logo da clínica no seu perfil e ela aparece automaticamente em todos os PDFs gerados.'
  },
  {
    pergunta: 'Como funciona o pagamento?',
    resposta:
      'Você escolhe o plano, paga pelo checkout seguro e o acesso é liberado automaticamente na conta do mesmo e-mail da compra.'
  },
  {
    pergunta: 'Posso testar antes de assinar o plano completo?',
    resposta:
      'Pode. O plano degustação libera o fluxo clínico por alguns dias para você atender pacientes reais e sentir a ferramenta na prática.'
  },
  {
    pergunta: 'Meus dados e os das pacientes ficam seguros?',
    resposta:
      'Os registros ficam na sua conta, com acesso por login. Nada de prontuário espalhado em papel, conversa de WhatsApp ou galeria do celular.'
  }
];

function PainelHero() {
  return (
    <div className="relative mx-auto w-full max-w-xl">
      {/* Cartão principal: bancada */}
      <div className="rounded-[2rem] bg-[#0a2e29] border border-white/10 shadow-2xl shadow-black/50 p-5 sm:p-6 rotate-[-1.5deg]">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300/80">
            Bancada de tricoscopia
          </span>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            Sessão ativa
          </span>
        </div>
        <div className="mt-4 rounded-3xl bg-[#06231f] border border-white/5 p-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs text-emerald-100/60">Densidade média</p>
              <p className="text-4xl font-extrabold text-white tracking-tight">
                142 <span className="text-base font-semibold text-emerald-200/70">fios/cm²</span>
              </p>
            </div>
            <div className="flex items-end gap-1.5 h-16" aria-hidden="true">
              {[38, 52, 44, 63, 58, 74, 88].map((altura, i) => (
                <span
                  key={i}
                  className={`w-3 rounded-t-md ${i === 6 ? 'bg-emerald-300' : 'bg-emerald-500/50'}`}
                  style={{ height: `${altura}%` }}
                />
              ))}
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[
              ['Folículos', '96'],
              ['Fios terminais', '81%'],
              ['Miniaturizados', '12%']
            ].map(([rotulo, valor]) => (
              <div key={rotulo} className="rounded-2xl bg-white/5 py-2.5 px-1">
                <p className="text-sm font-bold text-white">{valor}</p>
                <p className="text-[10px] text-emerald-100/50 leading-tight mt-0.5">{rotulo}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-4 flex items-center gap-2">
          {['Anamnese', 'Captura', 'Contagem', 'Laudo'].map((etapa, i) => (
            <React.Fragment key={etapa}>
              <span
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold ${
                  i < 3 ? 'bg-emerald-400 text-[#04211d]' : 'bg-white/10 text-emerald-100/70'
                }`}
              >
                {etapa}
              </span>
              {i < 3 && <span className="flex-1 h-px bg-emerald-400/40" aria-hidden="true" />}
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* Cartão flutuante: laudo */}
      <div className="flutuante absolute -bottom-10 -left-2 sm:-left-10 w-52 rounded-3xl bg-[#f6f1e7] text-[#12332e] shadow-2xl shadow-black/40 p-4" style={{ '--giro': '2deg' } as React.CSSProperties}>
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-[#0d9488] text-white flex items-center justify-center">
            <FileText className="w-4 h-4" />
          </span>
          <div className="leading-tight">
            <p className="text-xs font-extrabold">Laudo em PDF</p>
            <p className="text-[10px] text-[#12332e]/60">com a logo da sua clínica</p>
          </div>
        </div>
        <div className="mt-3 space-y-1.5" aria-hidden="true">
          <span className="block h-1.5 rounded-full bg-[#12332e]/15 w-full" />
          <span className="block h-1.5 rounded-full bg-[#12332e]/15 w-4/5" />
          <span className="block h-1.5 rounded-full bg-[#0d9488]/40 w-3/5" />
        </div>
      </div>

      {/* Cartão flutuante: comparador */}
      <div className="flutuante-lento absolute -top-6 -right-2 sm:-right-8 rounded-3xl bg-white text-[#12332e] shadow-2xl shadow-black/40 px-4 py-3" style={{ '--giro': '1.5deg' } as React.CSSProperties}>
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#0d9488]">Antes × depois</p>
        <p className="text-sm font-extrabold mt-0.5">Evolução visível</p>
      </div>
    </div>
  );
}

export function LandingView({ onEntrar, onCriarConta }: LandingViewProps) {
  const { configs } = useConfigPlanos();

  const rotuloLimite = (planoId: PlanoIdConfiguravel) => {
    const limite = configs[planoId].limitePacientes;
    if (limite === null) return 'Pacientes ilimitados';
    return limite === 1 ? 'Até 1 paciente' : `Até ${limite} pacientes`;
  };

  const itensPlano = (planoId: PlanoIdConfiguravel): string[] => {
    const config = configs[planoId];
    const itens = [
      rotuloLimite(planoId),
      `Acesso por ${config.diasValidade} dias`,
      'Prontuário e anamnese digital',
      'Bancada com contagem de fios',
      'Laudo em PDF com sua logo'
    ];
    if (config.recursos.comparadorAvancado) itens.push('Comparador antes e depois');
    if (config.recursos.atlas) itens.push('Atlas Clínico completo');
    if (config.recursos.portalPaciente) itens.push('Portal da paciente');
    if (config.recursos.examesIa) {
      itens.push(`Exames com IA (${config.recursos.limiteIaMes}/mês)`);
    } else if (config.recursos.examesManual) {
      itens.push('Registro de exames');
    }
    if (config.recursos.suportePrioritario) itens.push('Suporte prioritário');
    return itens;
  };

  const irPara = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen bg-[#f6f1e7] text-[#12332e] font-sans overflow-x-hidden">
      <style>{ESTILOS_ANIMACAO}</style>
      {/* ================= HERO ESCURO ================= */}
      <section className="relative bg-[#04211d] text-white">
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          aria-hidden="true"
          style={{
            background:
              'radial-gradient(circle at 85% 10%, rgba(45,212,191,0.18) 0%, transparent 45%), radial-gradient(circle at 10% 90%, rgba(13,148,136,0.22) 0%, transparent 50%)'
          }}
        />
        <header className="relative max-w-6xl mx-auto px-4 sm:px-6 pt-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 bg-white text-[#04211d] rounded-full pl-1.5 pr-4 py-1.5">
            <img src="/logo.png" alt="" className="w-8 h-8 rounded-full object-cover" />
            <span className="font-extrabold tracking-tight text-sm">TricoCalazans</span>
          </div>
          <nav className="hidden md:flex items-center gap-1 bg-white/10 backdrop-blur rounded-full p-1.5 text-sm font-semibold">
            <button onClick={() => irPara('fluxo')} className="px-4 py-1.5 rounded-full hover:bg-white/10 transition-colors">
              Como funciona
            </button>
            <button onClick={() => irPara('recursos')} className="px-4 py-1.5 rounded-full hover:bg-white/10 transition-colors">
              Recursos
            </button>
            <button onClick={() => irPara('planos')} className="px-4 py-1.5 rounded-full hover:bg-white/10 transition-colors">
              Planos
            </button>
            <button onClick={() => irPara('perguntas')} className="px-4 py-1.5 rounded-full hover:bg-white/10 transition-colors">
              Perguntas
            </button>
          </nav>
          <div className="flex items-center gap-2">
            <button onClick={onEntrar} className="px-3 py-2 text-sm font-bold text-emerald-50 hover:text-white transition-colors">
              Entrar
            </button>
            <button
              onClick={onCriarConta}
              className="inline-flex items-center gap-1.5 whitespace-nowrap bg-white text-[#04211d] text-[13px] sm:text-sm font-extrabold rounded-full px-3.5 sm:px-4 py-2.5 hover:bg-emerald-100 transition-colors"
            >
              Começar agora
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </header>

        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 pt-14 pb-36 grid lg:grid-cols-2 gap-16 items-center">
          <div>
            <span className="hero-entra inline-flex items-center gap-2 bg-white/10 border border-white/10 rounded-full px-3.5 py-1.5 text-xs font-bold text-emerald-200">
              <Sparkles className="w-3.5 h-3.5" />
              Fototricoscopia profissional, sem papel
            </span>
            <h1 style={{ animationDelay: '120ms' }} className="hero-entra mt-6 text-4xl sm:text-5xl xl:text-6xl font-extrabold tracking-tight leading-[1.05]">
              A clínica capilar inteira, num fluxo só.
            </h1>
            <p style={{ animationDelay: '240ms' }} className="hero-entra mt-5 text-base sm:text-lg text-emerald-50/75 leading-relaxed max-w-lg">
              Anamnese, fotos do tricoscópio, contagem de fios, comparador de evolução e laudo
              com a sua logo — tudo no mesmo lugar, do primeiro clique à entrega para a paciente.
            </p>
            <div style={{ animationDelay: '360ms' }} className="hero-entra mt-8 flex flex-wrap items-center gap-3">
              <button
                onClick={onCriarConta}
                className="inline-flex items-center gap-2 bg-emerald-400 text-[#04211d] font-extrabold rounded-full px-6 py-3.5 text-sm hover:bg-emerald-300 transition-colors shadow-lg shadow-emerald-400/20"
              >
                Criar minha conta
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => irPara('planos')}
                className="inline-flex items-center gap-2 bg-white/10 border border-white/15 font-bold rounded-full px-6 py-3.5 text-sm hover:bg-white/15 transition-colors"
              >
                Ver os planos
              </button>
            </div>
            <p style={{ animationDelay: '480ms' }} className="hero-entra mt-4 text-xs text-emerald-50/50 font-medium">
              Sem instalar nada · Funciona no celular, tablet e computador
            </p>
          </div>
          <div style={{ animationDelay: '200ms' }} className="hero-entra"><PainelHero /></div>
        </div>
      </section>

      {/* ================= FAIXA DE PROVA ================= */}
      <section className="relative max-w-6xl mx-auto px-4 sm:px-6">
        <Reveal><div className="relative -mt-24 rounded-[2rem] bg-[#12332e] text-white shadow-2xl shadow-[#12332e]/30 px-6 sm:px-10 py-8 grid sm:grid-cols-3 gap-6">
          {[
            ['4 etapas', 'do cadastro ao laudo, num fluxo guiado'],
            ['PDF na hora', 'com a identidade da sua clínica'],
            ['Antes × depois', 'evolução que a paciente enxerga']
          ].map(([numero, texto]) => (
            <div key={numero}>
              <p className="text-2xl sm:text-3xl font-extrabold tracking-tight text-emerald-300">{numero}</p>
              <p className="mt-1 text-sm text-emerald-50/70 leading-relaxed">{texto}</p>
            </div>
          ))}
        </div></Reveal>
      </section>

      {/* ================= FLUXO ================= */}
      <section id="fluxo" className="max-w-6xl mx-auto px-4 sm:px-6 pt-20 scroll-mt-8">
        <Reveal><p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#0d9488]">Como funciona</p>
        <h2 className="mt-3 text-3xl sm:text-4xl font-extrabold tracking-tight max-w-2xl">
          Do primeiro clique ao laudo, sem sair da tela.
        </h2></Reveal>
        <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {PASSOS.map((passo, i) => (
            <Reveal key={passo.titulo} atraso={i * 110}>
            <div className="rounded-[1.75rem] bg-white border border-[#12332e]/5 shadow-sm p-6 h-full">
              <div className="flex items-center justify-between">
                <span className="w-11 h-11 rounded-2xl bg-[#0d9488]/10 text-[#0d9488] flex items-center justify-center">
                  <passo.icone className="w-5 h-5" />
                </span>
                <span className="text-3xl font-extrabold text-[#12332e]/10">{i + 1}</span>
              </div>
              <h3 className="mt-4 font-extrabold tracking-tight">{passo.titulo}</h3>
              <p className="mt-1.5 text-sm text-[#12332e]/65 leading-relaxed">{passo.texto}</p>
            </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ================= RECURSOS (BENTO) ================= */}
      <section id="recursos" className="max-w-6xl mx-auto px-4 sm:px-6 pt-20 scroll-mt-8">
        <Reveal><p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#0d9488]">Recursos</p>
        <h2 className="mt-3 text-3xl sm:text-4xl font-extrabold tracking-tight max-w-2xl">
          Feito para a rotina de quem trata cabelo.
        </h2></Reveal>
        <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {RECURSOS.map((recurso, i) => (
            <Reveal key={recurso.titulo} atraso={i * 90} className={recurso.destaque ? 'sm:col-span-2 lg:col-span-1 lg:row-span-2' : ''}>
            <div
              className={`rounded-[1.75rem] p-6 border shadow-sm ${
                recurso.destaque
                  ? 'bg-[#04211d] text-white border-transparent flex flex-col justify-between'
                  : 'bg-white border-[#12332e]/5'
              }`}
            >
              <span
                className={`w-11 h-11 rounded-2xl flex items-center justify-center ${
                  recurso.destaque ? 'bg-emerald-400 text-[#04211d]' : 'bg-[#0d9488]/10 text-[#0d9488]'
                }`}
              >
                <recurso.icone className="w-5 h-5" />
              </span>
              <div className={recurso.destaque ? 'mt-16' : ''}>
                <h3 className="mt-4 font-extrabold tracking-tight">{recurso.titulo}</h3>
                <p className={`mt-1.5 text-sm leading-relaxed ${recurso.destaque ? 'text-emerald-50/70' : 'text-[#12332e]/65'}`}>
                  {recurso.texto}
                </p>
              </div>
            </div>
            </Reveal>
          ))}
          <Reveal atraso={450}>
          <div className="rounded-[1.75rem] p-6 bg-[#0d9488] text-white shadow-sm flex flex-col justify-between">
            <p className="text-lg font-extrabold tracking-tight leading-snug">
              Chega de ficha de papel e foto solta no celular.
            </p>
            <button
              onClick={onCriarConta}
              className="mt-6 inline-flex items-center gap-2 self-start bg-white text-[#04211d] font-extrabold rounded-full px-5 py-3 text-sm hover:bg-emerald-100 transition-colors"
            >
              Começar agora
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          </Reveal>
        </div>
      </section>

      {/* ================= PLANOS ================= */}
      <section id="planos" className="max-w-6xl mx-auto px-4 sm:px-6 pt-20 scroll-mt-8">
        <Reveal><p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#0d9488]">Planos</p>
        <h2 className="mt-3 text-3xl sm:text-4xl font-extrabold tracking-tight max-w-2xl">
          Comece degustando. Cresça quando fizer sentido.
        </h2></Reveal>
        <div className="mt-10 grid md:grid-cols-3 gap-4 items-stretch">
          {PLANOS_CONFIGURAVEIS.map((planoId, indicePlano) => {
            const config = configs[planoId];
            const destaque = planoId === 'anual';
            return (
              <Reveal key={planoId} atraso={indicePlano * 130}>
              <div
                className={`rounded-[1.75rem] p-6 flex flex-col shadow-sm border h-full ${
                  destaque
                    ? 'bg-[#04211d] text-white border-transparent shadow-xl shadow-[#04211d]/25'
                    : 'bg-white border-[#12332e]/5'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-extrabold tracking-tight">{config.nome}</h3>
                  {destaque && (
                    <span className="text-[10px] font-extrabold uppercase tracking-wider bg-emerald-400 text-[#04211d] rounded-full px-2.5 py-1">
                      Mais completo
                    </span>
                  )}
                </div>
                {config.diasValidade >= 365 ? (
                  <div className="mt-4">
                    <p>
                      <span className={`text-sm font-bold ${destaque ? 'text-emerald-300' : 'text-[#0d9488]'}`}>12x de </span>
                      <span className="text-4xl font-extrabold tracking-tight">{formatarPreco(config.preco / 12)}</span>
                      <span className={`text-sm font-semibold ${destaque ? 'text-emerald-50/60' : 'text-[#12332e]/50'}`}> /mês</span>
                    </p>
                    <p className={`mt-1 text-xs font-medium ${destaque ? 'text-emerald-50/55' : 'text-[#12332e]/45'}`}>
                      {formatarPreco(config.preco)} no ano · acesso por {config.diasValidade} dias
                    </p>
                  </div>
                ) : config.diasValidade >= 28 ? (
                  <div className="mt-4">
                    <p>
                      <span className="text-4xl font-extrabold tracking-tight">{formatarPreco(config.preco)}</span>
                      <span className={`text-sm font-semibold ${destaque ? 'text-emerald-50/60' : 'text-[#12332e]/50'}`}> /mês</span>
                    </p>
                    <p className={`mt-1 text-xs font-medium ${destaque ? 'text-emerald-50/55' : 'text-[#12332e]/45'}`}>
                      ≈ {formatarPreco(config.preco / config.diasValidade)} por dia · sem fidelidade
                    </p>
                  </div>
                ) : (
                  <p className="mt-4">
                    <span className="text-4xl font-extrabold tracking-tight">{formatarPreco(config.preco)}</span>
                    <span className={`text-sm font-semibold ${destaque ? 'text-emerald-50/60' : 'text-[#12332e]/50'}`}>
                      {' '}
                      / {config.diasValidade} dias
                    </span>
                  </p>
                )}
                <ul className="mt-5 space-y-2.5 flex-1">
                  {itensPlano(planoId).map((item) => (
                    <li key={item} className="flex items-start gap-2 text-sm">
                      <Check className={`w-4 h-4 mt-0.5 shrink-0 ${destaque ? 'text-emerald-300' : 'text-[#0d9488]'}`} />
                      <span className={destaque ? 'text-emerald-50/85' : 'text-[#12332e]/75'}>{item}</span>
                    </li>
                  ))}
                </ul>
                <button
                  onClick={onCriarConta}
                  className={`mt-6 w-full rounded-full py-3.5 text-sm font-extrabold transition-colors ${
                    destaque
                      ? 'bg-emerald-400 text-[#04211d] hover:bg-emerald-300'
                      : 'bg-[#04211d] text-white hover:bg-[#0a2e29]'
                  }`}
                >
                  {planoId === 'degustacao' ? 'Quero degustar' : 'Assinar este plano'}
                </button>
              </div>
              </Reveal>
            );
          })}
        </div>
        <p className="mt-4 text-xs text-[#12332e]/50 font-medium">
          Pagamento pelo checkout seguro. O acesso é liberado automaticamente na conta do e-mail usado na compra.
        </p>
      </section>

      {/* ================= FAQ ================= */}
      <section id="perguntas" className="max-w-3xl mx-auto px-4 sm:px-6 pt-20 scroll-mt-8">
        <Reveal><p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#0d9488] text-center">Perguntas frequentes</p>
        <h2 className="mt-3 text-3xl sm:text-4xl font-extrabold tracking-tight text-center">
          Antes de você perguntar.
        </h2></Reveal>
        <div className="mt-10 space-y-3">
          {PERGUNTAS.map((item, i) => (
            <Reveal key={item.pergunta} atraso={i * 80}>
            <details className="group rounded-[1.5rem] bg-white border border-[#12332e]/5 shadow-sm px-6 py-4">
              <summary className="cursor-pointer list-none font-extrabold tracking-tight flex items-center justify-between gap-4">
                {item.pergunta}
                <span className="text-[#0d9488] text-xl leading-none transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 text-sm text-[#12332e]/65 leading-relaxed">{item.resposta}</p>
            </details>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ================= CTA FINAL + RODAPÉ ================= */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-20 pb-16">
        <Reveal><div className="rounded-[2rem] bg-[#04211d] text-white text-center px-6 py-14 relative overflow-hidden">
          <div
            className="pointer-events-none absolute inset-0 opacity-60"
            aria-hidden="true"
            style={{
              background:
                'radial-gradient(circle at 50% 0%, rgba(45,212,191,0.22) 0%, transparent 55%)'
            }}
          />
          <div className="relative">
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight max-w-xl mx-auto">
              Sua próxima paciente já pode sair com laudo profissional.
            </h2>
            <p className="mt-4 text-emerald-50/70 max-w-md mx-auto text-sm sm:text-base leading-relaxed">
              Crie a conta, cadastre a logo da clínica e atenda hoje mesmo.
            </p>
            <button
              onClick={onCriarConta}
              className="mt-8 inline-flex items-center gap-2 bg-emerald-400 text-[#04211d] font-extrabold rounded-full px-7 py-4 text-sm hover:bg-emerald-300 transition-colors shadow-lg shadow-emerald-400/20"
            >
              Criar minha conta
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div></Reveal>
      </section>

      <footer className="bg-[#04211d] text-emerald-50/60">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <img src="/logo.png" alt="" className="w-8 h-8 rounded-full object-cover" />
            <span className="font-extrabold tracking-tight text-white text-sm">TricoCalazans</span>
          </div>
          <div className="flex items-center gap-5 text-sm font-semibold">
            <button onClick={() => irPara('fluxo')} className="hover:text-white transition-colors">Como funciona</button>
            <button onClick={() => irPara('planos')} className="hover:text-white transition-colors">Planos</button>
            <button onClick={onEntrar} className="hover:text-white transition-colors">Entrar</button>
          </div>
          <p className="text-xs">© {new Date().getFullYear()} TricoCalazans</p>
        </div>
      </footer>
    </div>
  );
}
