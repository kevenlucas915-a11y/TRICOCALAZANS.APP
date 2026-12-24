import React, { useState, useEffect } from 'react';
import {
  Check,
  X,
  Sparkles,
  ShieldCheck,
  Crown,
  Layers,
  ChevronRight,
  TrendingUp,
  CheckCircle2,
  Lock,
  HelpCircle,
  Smartphone,
  Calendar,
  ExternalLink,
  Zap,
  Gift
} from 'lucide-react';
import { PLANOS_DISPONIVEIS, PlanoConfig, PlanoId, LINKS_KIWIFY, planoExpirado } from '../types/assinatura';
import { useConfigPlanos } from '../services/configPlanosService';
import { useAuth } from '../context/AuthContext';
import { ehAdminEmail } from '../config/admins';
import { usuarioEhAdmin } from '../utils/fotosNuvem';

interface PlanosViewProps {
  onAbrirIndiqueGanhe?: () => void;
}

export const PlanosView: React.FC<PlanosViewProps> = ({ onAbrirIndiqueGanhe }) => {
  const { usuarioAtual } = useAuth();
  const { configs: configsPlanos } = useConfigPlanos();
  const ehAdmin = usuarioEhAdmin() || ehAdminEmail(usuarioAtual?.email);
  const cfgDegustacao = configsPlanos.degustacao;
  const cfgMensal = configsPlanos.mensal;
  const cfgAnual = configsPlanos.anual;
  const formatarPreco = (valor: number) =>
    valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const textoLimite = (limite: number | null) =>
    limite === null ? 'Pacientes ilimitados' : `Até ${limite} paciente${limite === 1 ? '' : 's'} cadastrado${limite === 1 ? '' : 's'}`;
  // A lista estática de recursos trazia o limite antigo fixo no texto
  // ("Cadastro de até 1 paciente..."). O item de pacientes passa a
  // refletir o limite configurado pelo admin, igual ao selo do card.
  const recursosComLimiteAtual = (plano: PlanoConfig, limite: number | null) =>
    plano.recursos.map((rec) =>
      /paciente/i.test(rec.texto) && /(cadastro|ilimitad)/i.test(rec.texto)
        ? {
            ...rec,
            texto:
              limite === null
                ? 'Cadastro de pacientes ilimitados para avaliação completa'
                : `Cadastro de até ${limite} paciente${limite === 1 ? '' : 's'} para avaliação completa`
          }
        : rec
    );
  const [faqAberta, setFaqAberta] = useState<number | null>(0);
  const [mensagemSucesso, setMensagemSucesso] = useState<string | null>(null);

  // Detectar retorno de pagamento da Kiwify via query parameters na URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('compra') === 'sucesso' || params.get('kiwify_status') === 'sucesso' || params.get('status') === 'sucesso') {
      setMensagemSucesso('🎉 Pagamento confirmado com sucesso! Sua assinatura foi ativada. Bem-vindo(a) ao TricoCalazans!');
    }
  }, []);

  const planoAtualId = usuarioAtual?.planoId || (ehAdmin ? 'master' : 'gratuito');
  const statusAtual = usuarioAtual?.planoStatus || (ehAdmin ? 'ativo' : 'trial');

  const formatarData = (iso?: string) => {
    if (!iso) return 'Ativo';
    try {
      return new Date(iso).toLocaleDateString('pt-BR');
    } catch {
      return 'Ativo';
    }
  };

  const handleIrParaCheckoutKiwify = (planoId: PlanoId) => {
    const urlBase = (LINKS_KIWIFY as Record<string, string>)[planoId] || LINKS_KIWIFY.mensal;
    try {
      const url = new URL(urlBase);
      if (usuarioAtual?.email) {
        url.searchParams.set('email', usuarioAtual.email);
      }
      if (usuarioAtual?.nome) {
        url.searchParams.set('name', usuarioAtual.nome);
      }
      if (usuarioAtual?.telefone) {
        url.searchParams.set('phone', usuarioAtual.telefone);
      }
      window.location.href = url.toString();
    } catch {
      window.location.href = urlBase;
    }
  };

  const toggleFaq = (index: number) => {
    setFaqAberta(faqAberta === index ? null : index);
  };

  const faqs = [
    {
      pergunta: `Como funciona o Plano Degustação de ${cfgDegustacao.diasValidade} dias (R$ ${formatarPreco(cfgDegustacao.preco)})?`,
      resposta: `O Plano Degustação permite testar na prática toda a usabilidade clínica do sistema: bancada digital com zoom 5x, rotação e filtros ópticos, anamnese capilar estruturada, laudo em PDF A4 sem marca e comparador Antes & Depois. Limite atual: ${textoLimite(cfgDegustacao.limitePacientes).toLowerCase()}. Atlas Clínico HD: ${cfgDegustacao.recursos.atlas ? 'incluso' : 'não incluso'}. Portal do Paciente: ${cfgDegustacao.recursos.portalPaciente ? 'incluso' : 'não incluso'}.`
    },
    {
      pergunta: 'Qual a diferença entre o Plano Mensal e o Plano Anual?',
      resposta: 'Ambos liberam pacientes ilimitados e acesso irrestrito ao Atlas Clínico HD. O Plano Anual oferece a maior economia (R$ 49,90/mês contra R$ 69,90/mês no avulso) e inclui com exclusividade o Envio de Acesso à Plataforma para os Pacientes (Portal do Paciente), permitindo que seus clientes acompanhem pelo celular suas fotos liberadas e orientações.'
    },
    {
      pergunta: 'Como funciona o cancelamento? Há fidelidade no Plano Mensal?',
      resposta: 'No Plano Mensal não há carência nem fidelidade; você pode cancelar a qualquer momento sem taxas adicionais. No Plano Anual, você garante a tarifa promocional de R$ 49,90/mês em até 12x no cartão com 1 ano completo de acesso ininterrupto.'
    },
    {
      pergunta: 'Quais métodos de pagamento são aceitos no checkout?',
      resposta: 'Os pagamentos são processados com total segurança pela Kiwify, aceitando PIX com liberação instantânea e Cartão de Crédito com parcelamento em até 12x.'
    },
    {
      pergunta: 'Os dados e fotos dos meus pacientes estão protegidos?',
      resposta: 'Sim! Seguimos rigorosamente a LGPD. Todos os dados, fotografias tricoscópicas e laudos são armazenados em nuvem de alta segurança com criptografia de ponta a ponta e backups diários.'
    },
    {
      pergunta: 'Posso acessar do computador, notebook ou tablet?',
      resposta: 'Sim! O TricoCalazans é 100% em nuvem e adaptado para telas de computadores, MacBooks, iPads e tablets no consultório.'
    }
  ];

  const planoDegustacao = PLANOS_DISPONIVEIS.find(p => p.id === 'degustacao') || PLANOS_DISPONIVEIS[0];
  const planoMensal = PLANOS_DISPONIVEIS.find(p => p.id === 'mensal') || PLANOS_DISPONIVEIS[1];
  const planoAnual = PLANOS_DISPONIVEIS.find(p => p.id === 'anual') || PLANOS_DISPONIVEIS[2];

  const getNomePlanoAtual = () => {
    if (ehAdmin) return 'Acesso Administrativo Vitalício (Master)';
    if (planoAtualId === 'gratuito') return 'Modo Gratuito (Demonstração)';
    if (planoAtualId === 'degustacao') return 'Plano Degustação (7 Dias)';
    if (planoAtualId === 'mensal') return 'Plano Mensal';
    if (planoAtualId === 'anual') return 'Plano Anual';
    if (planoAtualId === 'master') return 'Acesso Administrativo Vitalício (Master)';
    return 'Plano Clínico';
  };

  return (
    <div className="space-y-8 animate-fadeIn pb-14 max-w-6xl mx-auto">
      {/* 1. MENSAGEM DE SUCESSO TOAST */}
      {mensagemSucesso && (
        <div className="p-4 rounded-2xl bg-teal-600 text-white shadow-xl flex items-center justify-between gap-3 animate-fadeIn">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold">
            <CheckCircle2 className="w-5 h-5 text-teal-200 shrink-0" />
            <span>{mensagemSucesso}</span>
          </div>
          <button
            onClick={() => setMensagemSucesso(null)}
            className="p-1 rounded-lg hover:bg-white/20 text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 2. CABEÇALHO DA PÁGINA */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-teal-200/50 dark:border-teal-500/20">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl glass-button flex items-center justify-center text-teal-700 dark:text-teal-400">
              <Crown className="w-4 h-4" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Planos & Assinaturas Clínicas
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Escolha o formato ideal para diagnósticos, laudos em PDF e acompanhamento dos seus pacientes.
          </p>
        </div>

        {/* Resumo do Status Atual do Profissional (se logado) */}
        {usuarioAtual && (
          <div className="flex items-center gap-3 p-2.5 sm:p-3 rounded-2xl glass-card border border-teal-200/70 dark:border-teal-500/30">
            <div className="w-9 h-9 rounded-xl bg-teal-700 text-white flex items-center justify-center shadow-xs">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="text-left text-xs">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-900 dark:text-white">
                  {getNomePlanoAtual()}
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                  ehAdmin
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                    : planoAtualId === 'gratuito'
                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                    : statusAtual === 'ativo' 
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' 
                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                }`}>
                  {ehAdmin ? '👑 Administrador Vitalício' : planoAtualId === 'gratuito' ? 'Demonstração' : planoExpirado(usuarioAtual) ? 'Plano Expirado' : statusAtual === 'trial' ? 'Período Ativo' : 'Assinatura Ativa'}
                </span>
              </div>
              <span className="text-[11px] text-slate-400">
                {ehAdmin ? 'Todas as funcionalidades liberadas sem cobrança' : planoAtualId === 'gratuito' ? 'Acesso livre para demonstração' : `Vencimento: ${formatarData(usuarioAtual?.planoValidade)}`}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* BANNER INFORMATIVO PARA ADMINISTRADORES */}
      {ehAdmin && (
        <div className="p-4 sm:p-5 rounded-2xl glass-card border border-emerald-500/40 bg-emerald-500/[0.08] flex flex-col sm:flex-row items-center justify-between gap-4 animate-fadeIn">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-emerald-600/30">
              <Crown className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>Modo Administrador Ativo</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-extrabold uppercase">Vitalício</span>
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Sua conta de administrador ({usuarioAtual?.email || 'kevenlucas915@gmail.com'}) possui liberação irrestrita de todas as ferramentas: Atlas HD, prontuários e pacientes ilimitados, laudos em PDF e IA sem cobrança.
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              window.dispatchEvent(new CustomEvent('trico-navegar-tela', { detail: { tela: 'painel' } }));
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="shrink-0 w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <span>Ir para o Meu Painel</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 3. HERO BANNER DE AUTORIDADE CLÍNICA */}
      <div className="relative overflow-hidden rounded-3xl p-6 sm:p-7 bg-gradient-to-r from-teal-900 via-teal-800 to-slate-900 text-white shadow-xl">
        <div className="absolute right-0 top-0 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 max-w-2xl space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-500/20 text-teal-200 text-xs font-semibold">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Valor Percebido Imediato nas Consultas</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight leading-tight">
            Diagnósticos precisos, laudos de autoridade e fidelização garantida.
          </h2>
          <p className="text-xs sm:text-sm text-teal-100/90 leading-relaxed">
            Profissionais que entregam <strong>laudos estruturados</strong> e acompanhamento digital justificam consultas valorizadas e aceleram a adesão aos tratamentos capilares.
          </p>
        </div>
      </div>

      {/* BANNER PARA CONTINUAR EXPLORANDO NO MODO GRATUITO */}
      {!ehAdmin && usuarioAtual?.planoId === 'gratuito' && (
        <div className="p-4 sm:p-5 rounded-2xl glass-card border border-teal-500/30 flex flex-col sm:flex-row items-center justify-between gap-4 bg-teal-500/[0.04] animate-fadeIn">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-700/10 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Deseja conhecer as funcionalidades antes de assinar?
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Você pode transitar livremente por todas as telas do sistema para conhecer a bancada de análise capilar, laudos e comparador.
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              window.dispatchEvent(new CustomEvent('trico-navegar-tela', { detail: { tela: 'painel' } }));
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="shrink-0 w-full sm:w-auto px-5 py-2.5 rounded-xl glass-button text-xs font-bold text-slate-800 dark:text-slate-100 hover:text-teal-600 flex items-center justify-center gap-2 cursor-pointer transition-all hover:scale-[1.02]"
          >
            <span>Continuar no Modo Gratuito</span>
            <ChevronRight className="w-4 h-4 text-teal-600" />
          </button>
        </div>
      )}

      {/* 4. CARDS DOS 3 PLANOS (DEGUSTAÇÃO, MENSAL, ANUAL) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pt-2 items-stretch">

        {/* CARD 1: PLANO DEGUSTAÇÃO (7 DIAS) */}
        <div className="glass-card rounded-3xl flex flex-col justify-between transition-all duration-300 relative overflow-hidden border border-slate-200/80 dark:border-white/10 hover:border-teal-500/40 p-6 space-y-6">
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <span className="px-3 py-1 rounded-full bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300 text-xs font-bold uppercase tracking-wider flex items-center gap-1">
                <Zap className="w-3.5 h-3.5 text-amber-500" />
                <span>Teste {cfgDegustacao.diasValidade} Dias</span>
              </span>
              <span className="text-xs text-slate-400 font-medium">Degustação</span>
            </div>

            <div className="space-y-1">
              <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                {planoDegustacao.nome}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {planoDegustacao.subtitulo}
              </p>
            </div>

            {/* Preço Degustação */}
            <div className="pt-2 pb-4 border-b border-slate-200/60 dark:border-white/[0.08]">
              <div className="flex items-baseline gap-1">
                <span className="text-sm font-semibold text-slate-400">R$</span>
                <span className="text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  {formatarPreco(cfgDegustacao.preco)}
                </span>
                <span className="text-xs text-slate-400 font-medium">/único</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Acesso de {cfgDegustacao.diasValidade} dias para experimentar a tecnologia clínica.
              </p>
            </div>

            {/* Avisos de Restrição do Degustação */}
            <div className="space-y-2">
              <div className="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs flex items-center gap-2 text-amber-900 dark:text-amber-200">
                <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                <span>Atlas Clínico HD: <strong>{cfgDegustacao.recursos.atlas ? 'Incluso' : 'Não incluso'}</strong></span>
              </div>
              <div className="p-2.5 rounded-2xl bg-slate-100 dark:bg-white/[0.04] border border-slate-200/60 dark:border-white/[0.08] text-xs flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0" />
                <span>Limite: <strong>{textoLimite(cfgDegustacao.limitePacientes)}</strong></span>
              </div>
            </div>

            {/* Lista de Recursos */}
            <div className="space-y-2.5 text-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                O que você pode usar:
              </span>
              {recursosComLimiteAtual(planoDegustacao, cfgDegustacao.limitePacientes).map((rec, idx) => (
                <div key={idx} className="flex items-start gap-2.5">
                  {rec.incluso ? (
                    <div className="w-4 h-4 rounded-full bg-teal-500/15 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0 mt-0.5">
                      <Check className="w-3 h-3 stroke-[2.5]" />
                    </div>
                  ) : (
                    <div className="w-4 h-4 rounded-full bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0 mt-0.5">
                      <X className="w-3 h-3 stroke-[2.5]" />
                    </div>
                  )}
                  <span className={rec.incluso ? (rec.destaque ? 'font-bold text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-300') : 'text-slate-400 line-through'}>
                    {rec.texto}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <button
            onClick={() => handleIrParaCheckoutKiwify('degustacao')}
            className="w-full py-3.5 rounded-2xl font-bold text-xs transition-all flex items-center justify-center gap-2 glass-button text-slate-900 dark:text-white hover:border-teal-500 hover:scale-[1.01] cursor-pointer"
          >
            <span>Experimentar por R$ {formatarPreco(cfgDegustacao.preco)}</span>
            <ExternalLink className="w-4 h-4" />
          </button>
        </div>

        {/* CARD 2: PLANO MENSAL */}
        <div className="glass-card rounded-3xl flex flex-col justify-between transition-all duration-300 relative overflow-hidden border border-slate-200/80 dark:border-white/10 hover:border-teal-500/40 p-6 space-y-6">
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <span className="px-3 py-1 rounded-full bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300 text-xs font-bold uppercase tracking-wider">
                Flexibilidade Mês a Mês
              </span>
              <span className="text-xs text-slate-400 font-medium">Sem fidelidade</span>
            </div>

            <div className="space-y-1">
              <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                {planoMensal.nome}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {planoMensal.subtitulo}
              </p>
            </div>

            {/* Preço Mensal */}
            <div className="pt-2 pb-4 border-b border-slate-200/60 dark:border-white/[0.08]">
              <div className="flex items-baseline gap-1">
                <span className="text-sm font-semibold text-slate-400">R$</span>
                <span className="text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  {formatarPreco(cfgMensal.preco)}
                </span>
                <span className="text-xs text-slate-400 font-medium">/mês</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Cobrança mensal avulsa. Cancele quando desejar.
              </p>
            </div>

            {/* Diferencial do Portal */}
            <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs flex items-center gap-2.5 text-amber-900 dark:text-amber-200">
              <Lock className="w-4 h-4 text-amber-500 shrink-0" />
              <span>Envio de Acesso ao Portal: <strong>{cfgMensal.recursos.portalPaciente ? 'Incluso' : 'Não incluso'}</strong>{cfgMensal.recursos.portalPaciente ? '' : ' (Exclusivo Anual)'}</span>
            </div>

            {/* Lista de Recursos */}
            <div className="space-y-2.5 text-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                O que está incluso:
              </span>
              {recursosComLimiteAtual(planoMensal, cfgMensal.limitePacientes).map((rec, idx) => (
                <div key={idx} className="flex items-start gap-2.5">
                  {rec.incluso ? (
                    <div className="w-4 h-4 rounded-full bg-teal-500/15 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0 mt-0.5">
                      <Check className="w-3 h-3 stroke-[2.5]" />
                    </div>
                  ) : (
                    <div className="w-4 h-4 rounded-full bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0 mt-0.5">
                      <X className="w-3 h-3 stroke-[2.5]" />
                    </div>
                  )}
                  <span className={rec.incluso ? (rec.destaque ? 'font-bold text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-300') : 'text-slate-400 line-through'}>
                    {rec.texto}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <button
            onClick={() => handleIrParaCheckoutKiwify('mensal')}
            className="w-full py-3.5 rounded-2xl font-bold text-xs transition-all flex items-center justify-center gap-2 glass-button text-slate-900 dark:text-white hover:border-teal-500 hover:scale-[1.01] cursor-pointer"
          >
            <span>Assinar Mensal (R$ {formatarPreco(cfgMensal.preco)}/mês)</span>
            <ExternalLink className="w-4 h-4" />
          </button>
        </div>

        {/* CARD 3: PLANO ANUAL (DESTAQUE / MAIS RECOMENDADO) */}
        <div className="glass-card rounded-3xl flex flex-col justify-between transition-all duration-300 relative overflow-hidden border-2 border-teal-600 dark:border-teal-400 shadow-2xl scale-[1.02] bg-white/95 dark:bg-slate-900/95 p-6 space-y-6">
          {/* Badge de Destaque no Topo */}
          <div className="absolute top-0 right-0">
            <div className="px-4 py-1.5 rounded-bl-2xl bg-teal-700 text-white text-[11px] font-bold uppercase tracking-wider shadow-sm flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>Mais Escolhido • Economize 28%</span>
            </div>
          </div>

          <div className="space-y-5">
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 text-xs font-bold uppercase tracking-wider">
                Melhor Custo-Benefício
              </span>
            </div>

            <div className="space-y-1">
              <h3 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>{planoAnual.nome}</span>
                <Crown className="w-5 h-5 text-amber-500" />
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {planoAnual.subtitulo}
              </p>
            </div>

            {/* Preço Anual */}
            <div className="pt-2 pb-4 border-b border-teal-100 dark:border-teal-900/40">
              <div className="flex items-baseline gap-1">
                <span className="text-sm font-semibold text-teal-700 dark:text-teal-400">R$</span>
                <span className="text-4xl font-extrabold text-teal-700 dark:text-teal-400 tracking-tight">
                  {formatarPreco(cfgAnual.preco / 12)}
                </span>
                <span className="text-xs text-slate-400 font-medium">/mês</span>
              </div>
              <p className="text-[11px] text-teal-800 dark:text-teal-300 font-semibold mt-1">
                12x de R$ {formatarPreco(cfgAnual.preco / 12)} no cartão ou à vista no PIX (total de R$ {formatarPreco(cfgAnual.preco)} no ano).
              </p>
            </div>

            {/* Destaque do Portal do Paciente */}
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs flex items-center gap-2.5 text-emerald-900 dark:text-emerald-200">
              <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span><strong>Portal do Paciente Incluso:</strong> Seus pacientes acompanham fotos e orientações pelo celular!</span>
            </div>

            {/* Lista de Recursos */}
            <div className="space-y-2.5 text-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                Tudo do Plano Mensal, mais:
              </span>
              {recursosComLimiteAtual(planoAnual, cfgAnual.limitePacientes).map((rec, idx) => (
                <div key={idx} className="flex items-start gap-2.5">
                  <div className="w-4 h-4 rounded-full bg-teal-500/20 text-teal-700 dark:text-teal-300 flex items-center justify-center shrink-0 mt-0.5">
                    <Check className="w-3 h-3 stroke-[2.5]" />
                  </div>
                  <span className={rec.destaque ? 'font-bold text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-300'}>
                    {rec.texto}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <button
            onClick={() => handleIrParaCheckoutKiwify('anual')}
            className="w-full py-3.5 rounded-2xl font-bold text-xs transition-all flex items-center justify-center gap-2 bg-teal-700 hover:bg-teal-800 text-white shadow-lg shadow-teal-700/25 hover:scale-[1.01] cursor-pointer"
          >
            <span>Assinar Plano Anual (12x de R$ {formatarPreco(cfgAnual.preco / 12)})</span>
            <ExternalLink className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 5. TABELA COMPARATIVA DOS 3 PLANOS */}
      <div className="glass-card overflow-hidden rounded-3xl mt-8 border border-slate-200/80 dark:border-white/10">
        <div className="p-5 sm:p-6 border-b border-slate-200/60 dark:border-white/[0.08] flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl glass-button flex items-center justify-center text-teal-700 dark:text-teal-400">
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Comparativo Resumido dos Planos
            </h3>
            <p className="text-xs text-slate-400">
              Veja lado a lado as funcionalidades e permissões de cada modalidade.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/50 dark:bg-white/[0.02] text-slate-400 border-b border-slate-200/60 dark:border-white/[0.08]">
              <tr>
                <th className="py-3.5 px-5 font-bold">Funcionalidade</th>
                <th className="py-3.5 px-4 font-bold text-center">Degustação (R$ {formatarPreco(cfgDegustacao.preco)})</th>
                <th className="py-3.5 px-4 font-bold text-center">Plano Mensal (R$ {formatarPreco(cfgMensal.preco)})</th>
                <th className="py-3.5 px-4 font-bold text-center text-teal-700 dark:text-teal-400">Plano Anual (R$ {formatarPreco(cfgAnual.preco / 12)}/mês)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/50 dark:divide-white/[0.05]">
              <tr>
                <td className="py-3.5 px-5 font-semibold text-slate-800 dark:text-slate-200">
                  Atlas Clínico Tricoscópico HD
                </td>
                <td className="py-3.5 px-4 text-center font-bold text-amber-600 dark:text-amber-400">{cfgDegustacao.recursos.atlas ? '✓ Incluso HD' : '✕ Bloqueado'}</td>
                <td className="py-3.5 px-4 text-center font-bold text-teal-700 dark:text-teal-400">{cfgMensal.recursos.atlas ? '✓ Incluso HD' : '✕ Bloqueado'}</td>
                <td className="py-3.5 px-4 text-center font-bold text-teal-700 dark:text-teal-400">{cfgAnual.recursos.atlas ? '✓ Incluso HD' : '✕ Bloqueado'}</td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 font-semibold text-slate-800 dark:text-slate-200">
                  Limite de Pacientes Cadastrados
                </td>
                <td className="py-3.5 px-4 text-center font-bold text-amber-700 dark:text-amber-400">{textoLimite(cfgDegustacao.limitePacientes)}</td>
                <td className="py-3.5 px-4 text-center font-bold text-teal-700 dark:text-teal-400">{textoLimite(cfgMensal.limitePacientes)}</td>
                <td className="py-3.5 px-4 text-center font-bold text-teal-700 dark:text-teal-400">{textoLimite(cfgAnual.limitePacientes)}</td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 font-semibold text-slate-800 dark:text-slate-200">
                  Bancada de Tricoscopia (Zoom 5x e Filtros Ópticos)
                </td>
                <td className="py-3.5 px-4 text-center font-bold text-teal-700 dark:text-teal-400">✓ Incluso</td>
                <td className="py-3.5 px-4 text-center font-bold text-teal-700 dark:text-teal-400">✓ Incluso</td>
                <td className="py-3.5 px-4 text-center font-bold text-teal-700 dark:text-teal-400">✓ Incluso</td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 font-semibold text-slate-800 dark:text-slate-200">
                  Anamneses Clínicas & Laudos PDF A4 sem marca
                </td>
                <td className="py-3.5 px-4 text-center font-bold text-teal-700 dark:text-teal-400">✓ Incluso</td>
                <td className="py-3.5 px-4 text-center font-bold text-teal-700 dark:text-teal-400">✓ Incluso</td>
                <td className="py-3.5 px-4 text-center font-bold text-teal-700 dark:text-teal-400">✓ Incluso</td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 font-semibold text-slate-800 dark:text-slate-200">
                  Comparador Antes & Depois com Zoom Sincronizado
                </td>
                <td className="py-3.5 px-4 text-center font-bold text-teal-700 dark:text-teal-400">✓ Incluso</td>
                <td className="py-3.5 px-4 text-center font-bold text-teal-700 dark:text-teal-400">✓ Incluso</td>
                <td className="py-3.5 px-4 text-center font-bold text-teal-700 dark:text-teal-400">✓ Incluso</td>
              </tr>
              <tr className="bg-teal-50/30 dark:bg-teal-950/20 font-bold">
                <td className="py-3.5 px-5 text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>Envio de Acesso à Plataforma para os Pacientes (Portal do Paciente)</span>
                </td>
                <td className="py-3.5 px-4 text-center text-amber-700 dark:text-amber-400 font-semibold">
                  {cfgDegustacao.recursos.portalPaciente ? '✓ Liberado' : 'Bloqueado'}
                </td>
                <td className="py-3.5 px-4 text-center text-amber-700 dark:text-amber-400 font-semibold">
                  {cfgMensal.recursos.portalPaciente ? '✓ Liberado' : 'Bloqueado (Exclusivo Anual)'}
                </td>
                <td className="py-3.5 px-4 text-center text-emerald-700 dark:text-emerald-400 font-extrabold">
                  {cfgAnual.recursos.portalPaciente ? '✓ Liberado Ilimitado' : 'Bloqueado'}
                </td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 font-semibold text-slate-800 dark:text-slate-200">
                  Período de Validade
                </td>
                <td className="py-3.5 px-4 text-center text-slate-600 dark:text-slate-300">{cfgDegustacao.diasValidade} dias</td>
                <td className="py-3.5 px-4 text-center text-slate-600 dark:text-slate-300">Mensal ({cfgMensal.diasValidade} dias)</td>
                <td className="py-3.5 px-4 text-center font-bold text-emerald-600 dark:text-emerald-400">
                  {cfgAnual.diasValidade} dias (1 ano)
                </td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 font-semibold text-slate-800 dark:text-slate-200">
                  Economia no Investimento Anual
                </td>
                <td className="py-3.5 px-4 text-center text-slate-400">—</td>
                <td className="py-3.5 px-4 text-center text-slate-400">Sem desconto</td>
                <td className="py-3.5 px-4 text-center font-bold text-emerald-600 dark:text-emerald-400">
                  R$ 240,00 economizados no ano
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* 5.5 BANNER INDIQUE E GANHE NA TELA DE PLANOS */}
      <div className="p-6 rounded-3xl bg-gradient-to-r from-teal-500/10 via-emerald-500/15 to-transparent border border-teal-500/30 flex flex-col sm:flex-row items-center justify-between gap-4 mt-8 shadow-sm">
        <div className="flex items-center gap-4 text-left">
          <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-lg shadow-emerald-600/20">
            <Gift className="w-6 h-6" />
          </div>
          <div>
            <h4 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              Indique Colegas e Ganhe +30 Dias de Acesso
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-800 dark:text-emerald-300">
                10% OFF no Link
              </span>
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Compartilhe seu link exclusivo com desconto. A cada colega que assinar qualquer plano na Kiwify, você ganha 30 dias de assinatura estendida!
            </p>
          </div>
        </div>
        {onAbrirIndiqueGanhe && (
          <button
            onClick={onAbrirIndiqueGanhe}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-600/20 transition-all shrink-0 hover:scale-105 cursor-pointer flex items-center gap-1.5"
          >
            <Gift className="w-4 h-4" />
            Convidar Colegas
          </button>
        )}
      </div>

      {/* 6. PERGUNTAS FREQUENTES (FAQ) */}
      <div className="space-y-4 pt-4">
        <div className="text-center max-w-xl mx-auto space-y-1">
          <div className="inline-flex items-center gap-1.5 text-teal-700 dark:text-teal-400 text-xs font-bold uppercase tracking-wider">
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Tire Suas Dúvidas</span>
          </div>
          <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            Perguntas Frequentes
          </h3>
          <p className="text-xs text-slate-400">
            Transparência e segurança total para sua rotina clínica.
          </p>
        </div>

        <div className="max-w-3xl mx-auto space-y-3 pt-2">
          {faqs.map((faq, index) => {
            const aberta = faqAberta === index;
            return (
              <div
                key={index}
                className="glass-card rounded-2xl overflow-hidden border border-slate-200/80 dark:border-white/10 transition-all"
              >
                <button
                  type="button"
                  onClick={() => toggleFaq(index)}
                  className="w-full p-4 sm:p-5 text-left flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white cursor-pointer"
                >
                  <span>{faq.pergunta}</span>
                  <div className={`w-6 h-6 rounded-full glass-button flex items-center justify-center shrink-0 transition-transform ${aberta ? 'rotate-90 text-teal-700' : 'text-slate-400'}`}>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </div>
                </button>
                {aberta && (
                  <div className="px-5 pb-5 pt-0 text-xs text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-200/40 dark:border-white/[0.04] mt-2 pt-3 animate-fadeIn">
                    {faq.resposta}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
