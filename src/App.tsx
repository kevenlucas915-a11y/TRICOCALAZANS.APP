import React, { useState, useEffect, useRef } from 'react';
import { CASOS_ATLAS, ACHADOS_TRICOSCOPICOS } from './data/tricoscopiaData';
import { CasoAtlas } from './types/tricoscopia';
import { useTheme } from './context/ThemeContext';
import { AtlasGridView } from './components/AtlasGridView';
import { FichaCasoView } from './components/FichaCasoView';
import { MinhaCapturaView } from './components/MinhaCapturaView';
import { PacientesView } from './components/PacientesView';
import { PainelUsuarioView } from './components/PainelUsuarioView';
import { MeuPerfilView } from './components/MeuPerfilView';
import { AnamneseView } from './components/AnamneseView';
import { CalendarioView } from './components/CalendarioView';
import { PlanosView } from './components/PlanosView';
import { GuiaPagina } from './components/GuiaPagina';
import { LembreteConsultaModal } from './components/LembreteConsultaModal';
import { LoginView } from './components/LoginView';
import { LandingView } from './components/LandingView';
import { useAuth } from './context/AuthContext';
import { GerenciadorImagensModal } from './components/GerenciadorImagensModal';
import { inicializarCasosAtlas } from './services/casosAtlasService';
import { recuperarImagensLegadas } from './utils/imageStore';
import { getConsultasMarcadasHoje, updateStatusAgendamento } from './services/agendamentoService';
import { Agendamento, StatusAgendamento } from './types/agendamento';
import { Paciente, ConsultaRegistro } from './types/paciente';
import { usuarioEhAdmin } from './utils/fotosNuvem';
import { temAcessoAtlas, obterRotuloPlano, planoExpirado } from './types/assinatura';
import { useConfigPlanos } from './services/configPlanosService';
import {
  obterConvitePendente,
  limparConvitePendente,
  resgatarConvite,
  ErroCampanha,
  ERROS_DEFINITIVOS_CONVITE
} from './services/campanhasService';
import { PortalPacienteView } from './components/PortalPacienteView';
import { FluxoClinicoStepper } from './components/FluxoClinicoStepper';
import { ModalFechamentoConsulta } from './components/ModalFechamentoConsulta';
import { atualizarStatusAtendimento } from './services/pacientes';
import { pacienteVisivelNaConsulta } from './utils/fluxoPacientes';
import { 
  BookOpen, 
  Camera, 
  Search, 
  ShieldCheck, 
  Menu, 
  X, 
  Microscope, 
  Info, 
  Images, 
  Sun, 
  Moon, 
  GitCompare, 
  Sparkles, 
  Users, 
  LayoutDashboard, 
  User, 
  LogOut, 
  ChevronDown, 
  ChevronRight,
  UserCheck, 
  Bell, 
  MessageSquare,
  FileText,
  Calendar as CalendarIcon,
  Crown,
  Heart,
  CreditCard,
  Settings,
  Gift,
  Percent
} from 'lucide-react';
import { ModalConfigurarStripe } from './components/ModalConfigurarStripe';
import { ModalConfigurarIndicacoes } from './components/ModalConfigurarIndicacoes';
import { ModalConfigurarPlanos } from './components/ModalConfigurarPlanos';
import { ConviteView } from './components/ConviteView';
import { ModalIndiqueGanhe } from './components/ModalIndiqueGanhe';
import { 
  useBackHandler, 
  sincronizarRota, 
  registrarAvisoSaida,
  obterPathDaTela,
  obterTelaDoPath
} from './utils/navigationHistory';

type TelaAtiva = 'inicio' | 'atlas' | 'caso' | 'achados' | 'comparador' | 'captura' | 'pacientes' | 'painel' | 'login' | 'perfil' | 'anamnese' | 'calendario' | 'planos' | 'area-do-cliente' | 'convite';

export default function App() {
  const { theme, isDark, toggleTheme } = useTheme();
  const { usuarioAtual, estaAutenticado, logout, atualizarAssinatura, recarregarPerfil } = useAuth();
  const { configs: configsPlanos } = useConfigPlanos();
  const usuarioTemAtlas = temAcessoAtlas(usuarioAtual, configsPlanos);
  const [abaInicialLogin, setAbaInicialLogin] = useState<'login' | 'cadastro'>('login');
  const [codigoConvite, setCodigoConvite] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const match = window.location.pathname.match(/^\/convite\/([^/]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  });
  const [telaAtiva, setTelaAtiva] = useState<TelaAtiva>(() => {
    if (typeof window !== 'undefined') {
      const pathname = window.location.pathname;

      // 0. Link único de campanha (/convite/{codigo}) é público
      if (/^\/convite\/[^/]+/.test(pathname)) {
        return 'convite';
      }

      // 1. Checa rotas diretas com barramento de URL (ex: /planos, /vendas, /area-do-cliente)
      const telaPeloPath = obterTelaDoPath(pathname);
      if (telaPeloPath === 'planos') {
        return 'planos';
      }
      if (telaPeloPath === 'login') {
        return 'login';
      }
      if (telaPeloPath === 'area-do-cliente' || pathname.startsWith('/area-do-cliente') || window.location.search.includes('token=')) {
        return 'area-do-cliente';
      }

      // Parâmetros legados de busca (?tela=... ou #...)
      const params = new URLSearchParams(window.location.search);
      const urlTela = params.get('tela') || (window.location.hash ? window.location.hash.replace('#', '') : null);
      if (urlTela === 'planos' || urlTela === 'assinaturas' || urlTela === 'vendas' || urlTela === 'precos') {
        return 'planos';
      }
      if (urlTela === 'area-do-cliente') {
        return 'area-do-cliente';
      }
      if (urlTela === 'fotos-atlas' || urlTela === 'gerenciador') {
        if (!usuarioEhAdmin()) {
          return 'painel';
        }
      }

      // 2. Se o usuário estiver autenticado, restaura a rota do path ou última tela salva
      if (window.localStorage) {
        const savedUser = window.localStorage.getItem('trico_auth_user_active_v1');
        if (savedUser) {
          if (telaPeloPath && ['atlas', 'caso', 'achados', 'comparador', 'captura', 'pacientes', 'painel', 'perfil', 'anamnese', 'calendario', 'planos'].includes(telaPeloPath)) {
            return telaPeloPath as TelaAtiva;
          }

          const savedTela = window.localStorage.getItem('trico_ultima_tela_v1');
          if (savedTela === 'minha-captura' || savedTela === 'minha_captura' || savedTela === 'Minha Captura' || savedTela === 'captura') {
            return 'captura';
          }
          if (savedTela === 'fotos-atlas' || savedTela === 'gerenciador') {
            if (!usuarioEhAdmin()) {
              return 'painel';
            }
          }
          if (savedTela && ['atlas', 'caso', 'achados', 'comparador', 'captura', 'pacientes', 'painel', 'login', 'perfil', 'anamnese', 'calendario', 'planos'].includes(savedTela)) {
            return savedTela as TelaAtiva;
          }
          return 'painel';
        }
      }
    }
    return 'inicio';
  });

  // Salvar última tela aberta no localStorage
  useEffect(() => {
    if (typeof window !== 'undefined' && window.localStorage && estaAutenticado && telaAtiva !== 'area-do-cliente' && telaAtiva !== 'convite') {
      window.localStorage.setItem('trico_ultima_tela_v1', telaAtiva);
    }
  }, [telaAtiva, estaAutenticado]);

  // Monitorar mudanças de URL (ex: /planos, /area-do-cliente, /pacientes)
  useEffect(() => {
    const handleUrlChange = () => {
      if (typeof window !== 'undefined') {
        const matchConvite = window.location.pathname.match(/^\/convite\/([^/]+)/);
        if (matchConvite) {
          setCodigoConvite(decodeURIComponent(matchConvite[1]));
          setTelaAtiva('convite');
          return;
        }
        const telaPeloPath = obterTelaDoPath(window.location.pathname);
        if (telaPeloPath) {
          const temSessaoSalva = !!window.localStorage?.getItem('trico_auth_user_active_v1');
          setTelaAtiva(telaPeloPath === 'painel' && !temSessaoSalva ? 'inicio' : (telaPeloPath as TelaAtiva));
        }
      }
    };
    window.addEventListener('popstate', handleUrlChange);
    return () => window.removeEventListener('popstate', handleUrlChange);
  }, []);

  const [gerenciadorImagensAberto, setGerenciadorImagensAberto] = useState<boolean>(false);
  const [modalConfigIndicacoesAberto, setModalConfigIndicacoesAberto] = useState<boolean>(false);
  const [modalConfigPlanosAberto, setModalConfigPlanosAberto] = useState<boolean>(false);
  const [toastConvite, setToastConvite] = useState<{ tipo: 'sucesso' | 'info'; texto: string } | null>(null);
  const resgatePendenteRef = useRef<string | null>(null);
  const [modalIndiqueGanheAberto, setModalIndiqueGanheAberto] = useState<boolean>(false);

  // Monitoramento em tempo real do status de administrador (sem recarregar a página)
  const [ehAdmin, setEhAdmin] = useState<boolean>(() => usuarioEhAdmin());

  useEffect(() => {
    const checarAdmin = () => {
      const status = usuarioEhAdmin();
      setEhAdmin(status);
      // Se não for admin e tentar acessar gerenciador de fotos, redireciona para Meu Painel
      if (!status && gerenciadorImagensAberto) {
        setGerenciadorImagensAberto(false);
        setTelaAtiva('painel');
      }
    };

    checarAdmin();
  }, [usuarioAtual, estaAutenticado, gerenciadorImagensAberto]);

  const [menuUsuarioAberto, setMenuUsuarioAberto] = useState(false);
  const [casoSelecionadoId, setCasoSelecionadoId] = useState<string | null>(null);
  const [achadoSelecionadoId, setAchadoSelecionadoId] = useState<string | null>(null);
  const [toastAvisoVoltar, setToastAvisoVoltar] = useState<string | null>(null);

  // Registrar aviso de saída dupla para mobile (prevenção contra fechamento acidental)
  useEffect(() => {
    registrarAvisoSaida((mensagem) => {
      setToastAvisoVoltar(mensagem);
      setTimeout(() => setToastAvisoVoltar(null), 2500);
    });
  }, []);

  // Inicializar estado raiz no histórico do navegador com o barramento limpo de URL
  useEffect(() => {
    if (typeof window !== 'undefined' && window.history) {
      if (telaAtiva === 'convite') return;
      if (!window.history.state || !window.history.state.tela) {
        const pathAtual = obterPathDaTela(telaAtiva);
        const search = window.location.search || '';
        window.history.replaceState({ tela: telaAtiva, tricoRoot: true }, '', `${pathAtual}${search}`);
      }
    }
  }, []);

  // Inicializar e hidratar casos dinâmicos do Atlas (oficiais + customizados + editados)
  const [totalCasosMenu, setTotalCasosMenu] = useState<number>(() => CASOS_ATLAS.length);

  useEffect(() => {
    inicializarCasosAtlas().then(casos => {
      setTotalCasosMenu(casos.length);
    }).catch(() => {});

    const handleCasesUpdate = (e: any) => {
      const total = e?.detail?.total ?? CASOS_ATLAS.length;
      setTotalCasosMenu(total);
    };

    window.addEventListener('atlas-cases-updated', handleCasesUpdate);
    return () => {
      window.removeEventListener('atlas-cases-updated', handleCasesUpdate);
    };
  }, []);

  // Função centralizada para navegar entre telas e sincronizar o histórico do navegador
  const navegarPara = (novaTela: TelaAtiva, dados?: { casoId?: string; achadoId?: string }) => {
    if (novaTela === telaAtiva && dados?.casoId === casoSelecionadoId) return;

    sincronizarRota(novaTela, dados);
    setTelaAtiva(novaTela);
    if (dados?.casoId !== undefined) setCasoSelecionadoId(dados.casoId);
    if (dados?.achadoId !== undefined) setAchadoSelecionadoId(dados.achadoId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const mudarTela = (novaTela: TelaAtiva, dados?: { casoId?: string; achadoId?: string }) => {
    navegarPara(novaTela, dados);
    setMenuMobileAberto(false);
  };

  // Ouvir evento de navegação por histórico (botão Voltar do dispositivo)
  useEffect(() => {
    const handleNavegarTela = (ev: any) => {
      const detail = ev.detail;
      if (detail && detail.tela) {
        setTelaAtiva(detail.tela);
        if (detail.casoId !== undefined) setCasoSelecionadoId(detail.casoId);
        if (detail.achadoId !== undefined) setAchadoSelecionadoId(detail.achadoId);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };

    window.addEventListener('trico-navegar-tela', handleNavegarTela);
    return () => window.removeEventListener('trico-navegar-tela', handleNavegarTela);
  }, []);
  
  // Paciente em Atendimento Ativo no Fluxo Clínico Global (1. Paciente -> 2. Anamnese -> 3. Tricoscopia)
  // Persistido POR CONTA (uid): a chave antiga era global do navegador e fazia
  // uma conta nova herdar o paciente ativo de outra conta no mesmo aparelho.
  const [pacienteAtivoAtendimento, setPacienteAtivoAtendimento] = useState<Paciente | null>(null);
  const pacienteAtivoCarregadoParaUid = useRef<string | null>(null);
  // Consulta aberta explicitamente NESTA sessão (seletor, fila ou Nova
  // consulta). Sem isso, nenhum nome aparece na anamnese/captura/barra do
  // fluxo: abrir a aba mostra o seletor vazio, mesmo que exista paciente
  // ativo restaurado do aparelho ou de uma consulta anterior.
  const [consultaAbertaNestaSessao, setConsultaAbertaNestaSessao] = useState(false);
  const pacienteVisivel = pacienteVisivelNaConsulta(pacienteAtivoAtendimento, consultaAbertaNestaSessao);

  // Carregar o paciente ativo salvo DESTA conta ao logar/trocar de conta
  useEffect(() => {
    const uid = usuarioAtual?.uid || null;
    pacienteAtivoCarregadoParaUid.current = null;
    // Restaurar do aparelho não é abrir consulta: a anamnese abre neutra,
    // com o seletor vazio, até a pessoa escolher o paciente.
    setConsultaAbertaNestaSessao(false);
    if (typeof window === 'undefined' || !window.localStorage) return;
    // Chave legada global: descarta para não vazar paciente entre contas
    window.localStorage.removeItem('trico_paciente_ativo_v2');
    if (!uid) {
      setPacienteAtivoAtendimento(null);
      return;
    }
    let paciente: Paciente | null = null;
    try {
      const salvo = window.localStorage.getItem(`trico_paciente_ativo_v2:${uid}`);
      if (salvo) {
        const parsed = JSON.parse(salvo) as Paciente;
        const dono = parsed.profissionalUid || parsed.userId;
        // Só restaura se o paciente pertence a esta conta (ou não tem dono gravado)
        if (!dono || dono === uid) paciente = parsed;
      }
    } catch {}
    setPacienteAtivoAtendimento(paciente);
    pacienteAtivoCarregadoParaUid.current = uid;
  }, [usuarioAtual?.uid]);

  // Salvar paciente ativo no localStorage, sempre na chave da conta atual
  useEffect(() => {
    const uid = usuarioAtual?.uid || null;
    if (!uid || pacienteAtivoCarregadoParaUid.current !== uid) return;
    if (typeof window !== 'undefined' && window.localStorage) {
      if (pacienteAtivoAtendimento) {
        window.localStorage.setItem(`trico_paciente_ativo_v2:${uid}`, JSON.stringify(pacienteAtivoAtendimento));
      } else {
        window.localStorage.removeItem(`trico_paciente_ativo_v2:${uid}`);
      }
    }
  }, [pacienteAtivoAtendimento, usuarioAtual?.uid]);

  // Modal Global de Fechamento de Consulta em 1 Clique (Resumo Integrado)
  const [modalFechamentoConsultaAberto, setModalFechamentoConsultaAberto] = useState(false);
  const [dadosFechamentoConsulta, setDadosFechamentoConsulta] = useState<any>(null);

  useBackHandler(modalFechamentoConsultaAberto, () => {
    setModalFechamentoConsultaAberto(false);
    setDadosFechamentoConsulta(null);
  }, 'modalFechamentoConsultaGlobal');

  // Ouvinte global para disparo do Fechamento de Consulta de qualquer componente
  useEffect(() => {
    const handler = (e: any) => {
      const detail = e.detail;
      if (detail?.paciente) {
        setDadosFechamentoConsulta(detail);
        setModalFechamentoConsultaAberto(true);
      } else if (pacienteVisivel) {
        setDadosFechamentoConsulta({
          paciente: pacienteVisivel,
          fotosIniciais: detail?.fotosIniciais,
          metricasIniciais: detail?.metricasIniciais
        });
        setModalFechamentoConsultaAberto(true);
      }
    };
    window.addEventListener('trico-abrir-fechamento-consulta', handler);
    return () => window.removeEventListener('trico-abrir-fechamento-consulta', handler);
  }, [pacienteVisivel]);

  const [pacienteSelecionadoParaCaptura, setPacienteSelecionadoParaCaptura] = useState<{ id: string; nome: string } | null>(null);
  const [pacienteParaAnamnese, setPacienteParaAnamnese] = useState<Paciente | null>(null);
  // Anamnese/captura só recebem paciente de consulta aberta explicitamente
  // nesta sessão. Paciente restaurado do aparelho NÃO pré-preenche o
  // seletor (senão parece que a ficha já foi preenchida para outra pessoa).
  useEffect(() => {
    if (!consultaAbertaNestaSessao) {
      setPacienteParaAnamnese(null);
      setPacienteSelecionadoParaCaptura(null);
    }
  }, [consultaAbertaNestaSessao, pacienteAtivoAtendimento]);

  const [sessaoSelecionadaParaBancadaId, setSessaoSelecionadaParaBancadaId] = useState<string | null>(null);
  const [consultaNonce, setConsultaNonce] = useState(0);
  const [sinalSeletorNovaConsulta, setSinalSeletorNovaConsulta] = useState(0);
  const [modoBancadaAtual, setModoBancadaAtual] = useState<'registro' | 'analise'>('registro');

  // Função centralizada para definir paciente ativo em atendimento
  const handleDefinirPacienteAtivo = (pac: Paciente | null) => {
    // Definir paciente ativo é sempre uma escolha explícita (seletor da
    // anamnese, fila, Nova consulta); limpar volta ao estado neutro.
    setConsultaAbertaNestaSessao(!!pac);
    setPacienteAtivoAtendimento(pac);
    setPacienteParaAnamnese(pac);
    if (pac) {
      setPacienteSelecionadoParaCaptura({ id: pac.id, nome: pac.nome });
    } else {
      setPacienteSelecionadoParaCaptura(null);
    }
  };

  /**
   * Inicia a consulta do dia de um paciente (novo ou retorno):
   * marca em_atendimento, limpa os estados da consulta anterior
   * (nonce remonta anamnese/captura) e abre a ficha de anamnese.
   */
  const handleIniciarNovaConsulta = (paciente: Paciente) => {
    const emAtendimento: Paciente = {
      ...paciente,
      statusAtendimento: 'em_atendimento',
      atendimentoIniciadoEm: new Date().toISOString()
    };
    handleDefinirPacienteAtivo(emAtendimento);
    setSessaoSelecionadaParaBancadaId(null);
    setModoBancadaAtual('registro');
    setConsultaNonce((n) => n + 1);
    atualizarStatusAtendimento(paciente, 'em_atendimento').catch(() => {});
    navegarPara('anamnese');
  };

  /**
   * Encerra o atendimento atual e DESTRAVA o fluxo: o que foi preenchido
   * já está salvo (rascunho da ficha é automático por paciente), o paciente
   * ativo é limpo, a barra do fluxo some e abre o seletor da próxima
   * consulta. Finalizado = consulta do dia concluída; sair sem finalizar
   * devolve o paciente para a fila de aguardando, na posição original.
   */
  const handleEncerrarAtendimento = (finalizado: boolean, abrirSeletor = true) => {
    const paciente = pacienteAtivoAtendimento;
    if (paciente) {
      atualizarStatusAtendimento(paciente, finalizado ? 'finalizado' : 'aguardando').catch(() => {});
    }
    handleDefinirPacienteAtivo(null);
    setSessaoSelecionadaParaBancadaId(null);
    setModoBancadaAtual('registro');
    setConsultaNonce((n) => n + 1);
    navegarPara('pacientes');
    if (abrirSeletor) {
      setSinalSeletorNovaConsulta((n) => n + 1);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Passo atual do fluxo guiado (1: Paciente, 2: Anamnese, 3: Registro de Fotos por Área, 4: Contagem & Consulta)
  const passoAtualFluxo: 1 | 2 | 3 | 4 | null = 
    telaAtiva === 'pacientes' ? 1 :
    telaAtiva === 'anamnese' ? 2 :
    telaAtiva === 'captura' && modoBancadaAtual === 'registro' ? 3 :
    telaAtiva === 'captura' && modoBancadaAtual === 'analise' ? 4 : null;

  const handleNavegarPassoFluxo = (passo: 1 | 2 | 3 | 4) => {
    if (passo === 1) {
      navegarPara('pacientes');
    } else if (passo === 2) {
      navegarPara('anamnese');
    } else if (passo === 3) {
      setModoBancadaAtual('registro');
      navegarPara('captura');
    } else if (passo === 4) {
      setModoBancadaAtual('analise');
      navegarPara('captura');
    }
  };

  // Consultas de hoje para Lembrete Pop-up global
  const [agendamentosHojeApp, setAgendamentosHojeApp] = useState<Agendamento[]>([]);
  const [modalLembreteGlobalAberto, setModalLembreteGlobalAberto] = useState(false);

  // Executa varredura e recuperação ativa do acervo
  useEffect(() => {
    recuperarImagensLegadas().catch(() => {});
    
    // Carregar lembrete de consultas hoje
    getConsultasMarcadasHoje(usuarioAtual?.uid).then(lista => {
      setAgendamentosHojeApp(lista);
      if (lista.length > 0) {
        const jaExibiu = typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage.getItem('trico_lembrete_hoje_v1') : null;
        if (!jaExibiu) {
          setModalLembreteGlobalAberto(true);
          if (typeof window !== 'undefined' && window.sessionStorage) {
            window.sessionStorage.setItem('trico_lembrete_hoje_v1', 'true');
          }
        }
      }
    }).catch(() => {});
  }, [usuarioAtual]);

  // Atualizar status de agendamento a partir do lembrete rápido
  const handleAtualizarStatusAgendamento = async (id: string, status: StatusAgendamento) => {
    try {
      await updateStatusAgendamento(id, status, usuarioAtual?.uid);
      setAgendamentosHojeApp(prev => prev.map(a => a.id === id ? { ...a, status } : a));
    } catch (err) {
      console.warn('Erro ao atualizar status do agendamento:', err);
    }
  };

  // Configuração e retorno do Stripe Checkout
  const [modalStripeAbertoGlobal, setModalStripeAbertoGlobal] = useState(false);
  const [toastStripeMensagem, setToastStripeMensagem] = useState<{ tipo: 'sucesso' | 'info'; texto: string } | null>(null);

  // Resgatar convite pendente após login/cadastro/Google (link de campanha)
  useEffect(() => {
    if (!estaAutenticado || !usuarioAtual || telaAtiva === 'convite') return;
    const codigoPendente = obterConvitePendente();
    if (!codigoPendente) return;
    const chave = `${codigoPendente}:${usuarioAtual.uid}`;
    if (resgatePendenteRef.current === chave) return;
    resgatePendenteRef.current = chave;
    resgatarConvite(codigoPendente)
      .then(async (resultado) => {
        limparConvitePendente();
        try { await recarregarPerfil(); } catch {}
        setToastConvite({
          tipo: 'sucesso',
          texto: `Acesso liberado por ${resultado.dias} dias (${resultado.nomeCampanha}), válido até ${new Date(resultado.validade).toLocaleDateString('pt-BR')}.`
        });
        setTimeout(() => setToastConvite(null), 9000);
      })
      .catch((erro: any) => {
        const codigoErro = erro instanceof ErroCampanha ? erro.codigoErro : 'erro_servidor';
        if (ERROS_DEFINITIVOS_CONVITE.has(codigoErro)) {
          limparConvitePendente();
          setToastConvite({ tipo: 'info', texto: erro?.message || 'Não foi possível resgatar o convite.' });
          setTimeout(() => setToastConvite(null), 9000);
        }
      });
  }, [estaAutenticado, usuarioAtual?.uid, telaAtiva]);

  // Monitorar retorno de checkout da Stripe (?stripe_status=sucesso ou ?stripe_status=cancelado)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const stripeStatus = params.get('stripe_status');
    const sessionId = params.get('session_id');
    const planoParam = params.get('plano') || 'anual';

    if (stripeStatus === 'sucesso') {
      const planoAtivar = planoParam === 'mensal' ? 'mensal' : 'anual';
      
      // Sincroniza sessão no backend
      if (sessionId) {
        fetch('/api/stripe/verify-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, usuarioUid: usuarioAtual?.uid })
        }).catch(() => {});
      }

      // Atualiza estado local da assinatura
      atualizarAssinatura(planoAtivar, planoAtivar, 'cartao').catch(() => {});

      setToastStripeMensagem({
        tipo: 'sucesso',
        texto: `🎉 Pagamento aprovado no Stripe! Sua assinatura do Plano ${planoAtivar === 'mensal' ? 'Mensal' : 'Anual'} foi ativada com sucesso.`
      });

      // Limpa os parâmetros da URL sem recarregar a página
      const urlLimpa = window.location.pathname;
      window.history.replaceState({}, document.title, urlLimpa);
      
      setTimeout(() => setToastStripeMensagem(null), 8000);
    } else if (stripeStatus === 'cancelado') {
      setToastStripeMensagem({
        tipo: 'info',
        texto: 'O processo de checkout no Stripe foi cancelado. Você pode concluir a qualquer momento.'
      });
      const urlLimpa = window.location.pathname;
      window.history.replaceState({}, document.title, urlLimpa);
      setTimeout(() => setToastStripeMensagem(null), 5000);
    }
  }, [usuarioAtual]);
  
  // Termo de busca global do header
  const [termoBuscaHeader, setTermoBuscaHeader] = useState('');
  const [menuMobileAberto, setMenuMobileAberto] = useState(false);
  const menuUsuarioRef = useRef<HTMLDivElement>(null);

  // Fechar dropdown de usuário ao clicar fora ou pressionar Escape (sem poluir histórico do navegador)
  useEffect(() => {
    if (!menuUsuarioAberto) return;
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (menuUsuarioRef.current && !menuUsuarioRef.current.contains(e.target as Node)) {
        setMenuUsuarioAberto(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuUsuarioAberto(false);
    };
    document.addEventListener('pointerdown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuUsuarioAberto]);

  // Sincronização do botão Voltar para modais e gavetas (declarado com segurança após os estados)
  useBackHandler(menuMobileAberto, () => setMenuMobileAberto(false), 'menuMobile');
  useBackHandler(modalLembreteGlobalAberto, () => setModalLembreteGlobalAberto(false), 'modalLembrete');
  useBackHandler(modalStripeAbertoGlobal, () => setModalStripeAbertoGlobal(false), 'modalStripe');
  useBackHandler(gerenciadorImagensAberto, () => setGerenciadorImagensAberto(false), 'gerenciadorImagens');

  // Auxiliares de iniciais e primeiro nome seguros
  const iniciaisUsuario = (usuarioAtual?.nome || 'Profissional')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(n => n[0] || '')
    .join('')
    .toUpperCase() || 'TC';

  const primeiroNomeUsuario = (usuarioAtual?.nome || 'Profissional').trim().split(/\s+/)[0] || 'Profissional';

  // Navegar para ficha de um caso
  const handleAbrirCaso = (casoId: string) => {
    navegarPara('caso', { casoId });
  };

  // Navegar para comparação de paciente
  const handleAbrirComparacao = (_casoAId?: string, _casoBId?: string) => {
    navegarPara('pacientes');
  };

  // Navegar para achado específico
  const handleAbrirAchado = (achadoId: string) => {
    navegarPara('achados', { achadoId });
  };

  // Voltar para a galeria
  const handleVoltarAtlas = () => {
    navegarPara('atlas');
  };

  // Iniciar exame/captura com paciente pré-selecionado (Modo Registro de Fotos)
  const handleIniciarCapturaPaciente = (paciente: { id: string; nome: string } | Paciente) => {
    if (pacienteAtivoAtendimento?.id !== paciente.id || !consultaAbertaNestaSessao) {
      setConsultaNonce((n) => n + 1);
      setSessaoSelecionadaParaBancadaId(null);
      if ((paciente as Paciente).nome && (paciente as Paciente).createdAt) {
        atualizarStatusAtendimento(paciente as Paciente, 'em_atendimento').catch(() => {});
      }
    }
    handleDefinirPacienteAtivo(paciente as Paciente);
    setModoBancadaAtual('registro');
    navegarPara('captura');
  };

  // Carregar sessão de fototricoscopia na bancada (Modo Contagem & Consulta)
  const handleCarregarSessaoNaBancada = (sessionId: string) => {
    setSessaoSelecionadaParaBancadaId(sessionId);
    setModoBancadaAtual('analise');
    navegarPara('captura');
  };

  // Iniciar anamnese para paciente específico
  const handleIniciarAnamnesePaciente = (paciente: Paciente | { id: string; nome: string }) => {
    if (pacienteAtivoAtendimento?.id !== paciente.id || !consultaAbertaNestaSessao) {
      setConsultaNonce((n) => n + 1);
      setSessaoSelecionadaParaBancadaId(null);
      if ((paciente as Paciente).createdAt) {
        atualizarStatusAtendimento(paciente as Paciente, 'em_atendimento').catch(() => {});
      }
    }
    handleDefinirPacienteAtivo(paciente as Paciente);
    navegarPara('anamnese');
  };

  // Tratar busca global
  const handleBuscar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!termoBuscaHeader.trim()) return;

    // Verificar se corresponde diretamente ao nome de um caso
    const casoExato = CASOS_ATLAS.find(c => 
      c.nome.toLowerCase().includes(termoBuscaHeader.toLowerCase())
    );

    if (casoExato) {
      handleAbrirCaso(casoExato.id);
    } else {
      setTelaAtiva('atlas');
    }
  };

  const casoAtual = CASOS_ATLAS.find(c => c.id === casoSelecionadoId);

  // PÁGINA PÚBLICA DO LINK ÚNICO DE CAMPANHA (/convite/{codigo})
  if (telaAtiva === 'convite' && codigoConvite) {
    return (
      <div className={`min-h-screen ${isDark ? 'dark bg-[#030e0d]' : 'bg-slate-50'}`}>
        <ConviteView
          codigo={codigoConvite}
          onEntrar={() => navegarPara('login')}
          onIrParaPainel={() => navegarPara('painel')}
          onNavegarParaPlanos={() => navegarPara('planos')}
        />
      </div>
    );
  }

  // Se estiver na Área do Cliente (Portal do Paciente - SÓ LEITURA)
  if (telaAtiva === 'area-do-cliente') {
    return (
      <div className={`min-h-screen ${isDark ? 'dark bg-[#030e0d]' : 'bg-slate-50'}`}>
        <PortalPacienteView
          onVoltarParaProfissional={() => {
            if (typeof window !== 'undefined' && window.history) {
              window.history.pushState({}, '', '/');
            }
            setTelaAtiva(estaAutenticado ? 'painel' : 'login');
          }}
        />
      </div>
    );
  }

  // PÁGINA PÚBLICA DE VENDAS / PLANOS E ASSINATURAS (ACESSO LIVRE VIA /planos, /assinaturas, /vendas)
  // Permite que qualquer pessoa ou visitante veja a página de vendas sem ser bloqueado pela tela de login!
  if (telaAtiva === 'planos' && !estaAutenticado) {
    return (
      <div className={`min-h-screen ${isDark ? 'dark bg-[#030e0d]' : 'bg-slate-50'} flex flex-col font-sans transition-colors relative`}>
        {/* Topbar Pública com Marca, Alternador de Tema e Botão de Login */}
        <header className="sticky top-0 z-30 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border-b border-teal-500/20 px-4 sm:px-8 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-700 text-white flex items-center justify-center font-black text-sm shadow-md shadow-teal-700/25">
              TC
            </div>
            <div>
              <span className="font-extrabold text-sm tracking-tight text-slate-900 dark:text-white">
                TricoCalazans
              </span>
              <span className="text-[10px] text-teal-600 dark:text-teal-400 font-semibold block leading-none">
                Planos & Assinaturas Clínicas
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={toggleTheme}
              className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white glass-button transition-colors"
              title={isDark ? 'Mudar para Modo Claro' : 'Mudar para Modo Escuro'}
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
            </button>

            <button
              onClick={() => {
                navegarPara('login');
              }}
              className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold transition-all shadow-md shadow-teal-700/25"
            >
              Já sou Assinante / Entrar
            </button>
          </div>
        </header>

        {/* Conteúdo da Página de Vendas */}
        <main className="flex-1 max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-16 w-full">
          <PlanosView onAbrirIndiqueGanhe={() => setModalIndiqueGanheAberto(true)} />
        </main>
      </div>
    );
  }

  // PÁGINA PÚBLICA DE VENDAS (porta de entrada de quem chega pelo link sem login)
  if (!estaAutenticado && telaAtiva === 'inicio') {
    return (
      <LandingView
        onEntrar={() => { setAbaInicialLogin('login'); navegarPara('login'); }}
        onCriarConta={() => { setAbaInicialLogin('cadastro'); navegarPara('login'); }}
      />
    );
  }

  // TELA DE LOGIN TOTALMENTE ISOLADA (SEM SIDEBAR, SEM TOPBAR, ACESSO RESTRITO)
  if (telaAtiva === 'login' || (!estaAutenticado && telaAtiva !== 'inicio')) {
    return (
      <div className={`min-h-screen ${isDark ? 'dark bg-[#030e0d]' : 'bg-slate-50'} flex flex-col font-sans transition-colors relative`}>
        {/* Controles de Topo: Alternador de Tema, Conhecer Planos e Portal do Paciente */}
        <div className="absolute top-4 right-4 sm:top-6 sm:right-6 flex items-center gap-2.5 z-20">
          <button
            onClick={() => {
              navegarPara('planos');
            }}
            className="text-xs px-3.5 py-2 rounded-xl text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/60 font-semibold transition-all border border-amber-300/70 dark:border-amber-800/50 flex items-center gap-2 glass-card shadow-xs"
          >
            <Crown className="w-3.5 h-3.5 text-amber-500" />
            <span className="hidden sm:inline">Planos & Assinaturas</span>
          </button>

          <button
            onClick={() => {
              if (typeof window !== 'undefined' && window.history) {
                window.history.pushState({}, '', '/area-do-cliente');
              }
              setTelaAtiva('area-do-cliente');
            }}
            className="text-xs px-3.5 py-2 rounded-xl text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/60 font-semibold transition-all border border-teal-200/70 dark:border-teal-800/50 flex items-center gap-2 glass-card shadow-xs"
          >
            <Heart className="w-3.5 h-3.5 text-rose-500" />
            <span className="hidden sm:inline">Área do Paciente</span>
          </button>

          <button
            onClick={toggleTheme}
            className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white glass-button transition-colors"
            title={isDark ? 'Mudar para Modo Claro' : 'Mudar para Modo Escuro'}
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
          </button>
        </div>

        {/* Formulário de Login / Cadastro Centralizado */}
        <main className="flex-1 flex items-center justify-center">
          <LoginView
            abaInicial={abaInicialLogin}
            onLoginSucesso={(foiCadastro?: boolean) => {
              if (foiCadastro) {
                // Novos usuários cadastrados são redirecionados diretamente para a tela de planos
                navegarPara('planos');
              } else {
                setTelaAtiva('painel');
              }
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen text-slate-800 dark:text-slate-100 flex flex-col lg:flex-row font-sans selection:bg-teal-500/20 selection:text-teal-900 dark:selection:bg-teal-500/30 dark:selection:text-teal-200 transition-colors w-full max-w-full overflow-x-hidden">
      {/* OVERLAY PARA MOBILE QUANDO SIDEBAR ESTIVER ABERTA */}
      {menuMobileAberto && (
        <div 
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-40 lg:hidden animate-fadeIn" 
          onClick={() => setMenuMobileAberto(false)} 
        />
      )}

      {/* ========================================================================= */}
      {/* 1. SIDEBAR À ESQUERDA (FIXA NO DESKTOP, GAVETA DESLIZANTE NO MOBILE) */}
      {/* ========================================================================= */}
      <aside className={`fixed inset-y-0 left-0 z-50 w-72 sidebar-teal-gradient flex flex-col justify-between transition-transform duration-300 ease-in-out lg:translate-x-0 ${
        menuMobileAberto ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'
      }`}>
        {/* Barra protetora para o topo em dispositivos móveis / notch no menu lateral */}
        <div 
          className="lg:hidden w-full bg-white dark:bg-slate-900 border-b border-slate-200/50 dark:border-slate-800/60 shrink-0" 
          style={{ height: 'max(1.75rem, env(safe-area-inset-top, 28px))' }} 
        />

        {/* Topo da Sidebar: Logo & Identidade Clínica */}
        <div className="p-4 sm:p-5 border-b border-teal-200/60 dark:border-teal-500/20 flex items-center justify-between">
          <div 
            onClick={() => { setTelaAtiva('painel'); setMenuMobileAberto(false); }}
            className="flex items-center gap-3 cursor-pointer select-none group"
          >
            <div className="w-10 h-10 rounded-2xl overflow-hidden group-hover:scale-105 transition-all shadow-md shadow-teal-700/20 shrink-0 border border-teal-600/30 bg-[#0294a5]">
              <img src="/logo.png" alt="TricoCalazans" className="w-full h-full object-cover" />
            </div>
            <div className="min-w-0">
              <span className="text-base font-bold text-slate-900 dark:text-slate-100 tracking-tight leading-tight block truncate">
                TricoCalazans
              </span>
              <span className="text-[11px] text-teal-800/90 dark:text-teal-300 font-medium truncate block">
                Manual & Prontuário Digital
              </span>
            </div>
          </div>

          <button 
            onClick={() => setMenuMobileAberto(false)}
            className="lg:hidden p-1.5 rounded-xl bg-white/60 dark:bg-white/10 text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            title="Fechar Menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navegação da Sidebar: Seções e Links em PT/BR */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-5 scrollbar-thin">
          {/* SEÇÃO 1: ATENDIMENTO */}
          <div className="space-y-1">
            <span className="px-3 text-[10px] font-bold text-teal-900/70 dark:text-teal-300/70 uppercase tracking-wider block">
              ATENDIMENTO
            </span>

            {/* Item 1: Meu Painel — selo "Visão Geral" */}
            <button
              onClick={() => {
                if (estaAutenticado) {
                  mudarTela('painel');
                } else {
                  mudarTela('login');
                }
              }}
              className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between text-xs font-semibold transition-all ${
                telaAtiva === 'painel'
                  ? 'bg-teal-700 text-white shadow-md shadow-teal-700/25'
                  : 'text-slate-700 dark:text-slate-200 hover:text-teal-950 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/[0.08]'
              }`}
            >
              <div className="flex items-center gap-3">
                <LayoutDashboard className="w-4 h-4 shrink-0" />
                <span>Meu Painel</span>
              </div>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono ${
                telaAtiva === 'painel' 
                  ? 'bg-white/20 text-white' 
                  : 'bg-teal-500/10 text-teal-800 dark:text-teal-300'
              }`}>
                Visão Geral
              </span>
            </button>

            {/* Item 2: Agenda — subtítulo "Calendário" */}
            <button
              onClick={() => { 
                if (estaAutenticado) {
                  mudarTela('calendario'); 
                } else {
                  mudarTela('login');
                }
              }}
              className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between text-xs font-semibold transition-all ${
                telaAtiva === 'calendario'
                  ? 'bg-teal-700 text-white shadow-md shadow-teal-700/25'
                  : 'text-slate-700 dark:text-slate-200 hover:text-teal-950 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/[0.08]'
              }`}
            >
              <div className="flex items-center gap-3">
                <CalendarIcon className={`w-4 h-4 shrink-0 ${telaAtiva === 'calendario' ? 'text-white' : 'text-teal-700 dark:text-teal-400'}`} />
                <span>Agenda</span>
              </div>
              {agendamentosHojeApp.length > 0 ? (
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                  telaAtiva === 'calendario' 
                    ? 'bg-white/20 text-white' 
                    : 'bg-teal-700 text-white animate-pulse'
                }`}>
                  {agendamentosHojeApp.length} hoje
                </span>
              ) : (
                <span className={`text-[10px] ${telaAtiva === 'calendario' ? 'text-white/80' : 'text-slate-400'}`}>
                  Calendário
                </span>
              )}
            </button>

            {/* Item 3: Pacientes — subtítulo "Prontuários" */}
            <button
              onClick={() => { 
                if (estaAutenticado) {
                  mudarTela('pacientes'); 
                } else {
                  mudarTela('login');
                }
              }}
              className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between text-xs font-semibold transition-all ${
                telaAtiva === 'pacientes'
                  ? 'bg-teal-700 text-white shadow-md shadow-teal-700/25'
                  : 'text-slate-700 dark:text-slate-200 hover:text-teal-950 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/[0.08]'
              }`}
            >
              <div className="flex items-center gap-3">
                <Users className="w-4 h-4 shrink-0" />
                <span>Pacientes</span>
              </div>
              <span className={`text-[10px] ${telaAtiva === 'pacientes' ? 'text-white/80' : 'text-slate-400'}`}>
                Prontuários
              </span>
            </button>

            {/* Item 4: Anamnese — selo "Formulários" */}
            <button
              onClick={() => { 
                if (estaAutenticado) {
                  mudarTela('anamnese'); 
                } else {
                  mudarTela('login');
                }
              }}
              className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between text-xs font-semibold transition-all ${
                telaAtiva === 'anamnese'
                  ? 'bg-teal-700 text-white shadow-md shadow-teal-700/25'
                  : 'text-slate-700 dark:text-slate-200 hover:text-teal-950 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/[0.08]'
              }`}
            >
              <div className="flex items-center gap-3">
                <FileText className={`w-4 h-4 shrink-0 ${telaAtiva === 'anamnese' ? 'text-white' : 'text-teal-700 dark:text-teal-400'}`} />
                <span>Anamnese</span>
              </div>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                telaAtiva === 'anamnese' 
                  ? 'bg-white/20 text-white' 
                  : 'bg-teal-500/15 text-teal-800 dark:text-teal-300'
              }`}>
                Formulários
              </span>
            </button>

            {/* Item 5: Tricoscopia — subtítulo "Bancada" */}
            <button
              onClick={() => { 
                if (estaAutenticado) {
                  mudarTela('captura'); 
                } else {
                  mudarTela('login');
                }
              }}
              className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between text-xs font-semibold transition-all ${
                telaAtiva === 'captura'
                  ? 'bg-teal-700 text-white shadow-md shadow-teal-700/25'
                  : 'text-slate-700 dark:text-slate-200 hover:text-teal-950 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/[0.08]'
              }`}
            >
              <div className="flex items-center gap-3">
                <Camera className="w-4 h-4 shrink-0" />
                <span>Tricoscopia</span>
              </div>
              <span className={`text-[10px] ${telaAtiva === 'captura' ? 'text-white/80' : 'text-slate-400'}`}>
                Bancada
              </span>
            </button>

            {/* Item 6: Evolução do Tratamento (Comparador Lado a Lado) */}
            <button
              onClick={() => { 
                if (estaAutenticado) {
                  mudarTela('comparador'); 
                } else {
                  mudarTela('login');
                }
              }}
              className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between text-xs font-semibold transition-all ${
                telaAtiva === 'comparador'
                  ? 'bg-teal-700 text-white shadow-md shadow-teal-700/25'
                  : 'text-slate-700 dark:text-slate-200 hover:text-teal-950 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/[0.08]'
              }`}
            >
              <div className="flex items-center gap-3">
                <GitCompare className={`w-4 h-4 shrink-0 ${telaAtiva === 'comparador' ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'}`} />
                <span>Evolução do Paciente</span>
              </div>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                telaAtiva === 'comparador'
                  ? 'bg-white/20 text-white' 
                  : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
              }`}>
                Lado a Lado
              </span>
            </button>
          </div>

          {/* SEÇÃO 2: ANÁLISE & REFERÊNCIA */}
          <div className="space-y-1">
            <span className="px-3 text-[10px] font-bold text-teal-900/70 dark:text-teal-300/70 uppercase tracking-wider block">
              ANÁLISE & REFERÊNCIA
            </span>

            {/* Item 1: Atlas Clínico — selo com o número de casos ou exclusivo planos pagos */}
            <button
              onClick={() => { 
                mudarTela('atlas'); 
                setCasoSelecionadoId(null); 
              }}
              className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between text-xs font-semibold transition-all ${
                telaAtiva === 'atlas' || telaAtiva === 'caso'
                  ? 'bg-teal-700 text-white shadow-md shadow-teal-700/25'
                  : 'text-slate-700 dark:text-slate-200 hover:text-teal-950 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/[0.08]'
              }`}
            >
              <div className="flex items-center gap-3">
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>Atlas Clínico</span>
              </div>
              {usuarioTemAtlas ? (
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                  telaAtiva === 'atlas' || telaAtiva === 'caso'
                    ? 'bg-white/20 text-white' 
                    : 'bg-teal-500/15 text-teal-800 dark:text-teal-300'
                }`}>
                  {totalCasosMenu} casos
                </span>
              ) : (
                <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-amber-400/20 text-amber-700 dark:text-amber-300 flex items-center gap-1 border border-amber-400/30">
                  <Crown className="w-3 h-3 text-amber-500" />
                  <span>Planos Pagos</span>
                </span>
              )}
            </button>
          </div>

          {/* SEÇÃO 3: MINHA CONTA */}
          <div className="space-y-1">
            <span className="px-3 text-[10px] font-bold text-teal-900/70 dark:text-teal-300/70 uppercase tracking-wider block">
              MINHA CONTA
            </span>

            {/* Item 1: Meu Perfil — subtítulo "Dados & Senha" */}
            <button
              onClick={() => { 
                if (estaAutenticado) {
                  mudarTela('perfil'); 
                } else {
                  mudarTela('login');
                }
              }}
              className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between text-xs font-semibold transition-all ${
                telaAtiva === 'perfil'
                  ? 'bg-teal-700 text-white shadow-md shadow-teal-700/25'
                  : 'text-slate-700 dark:text-slate-200 hover:text-teal-950 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/[0.08]'
              }`}
            >
              <div className="flex items-center gap-3">
                <User className="w-4 h-4 shrink-0" />
                <span>Meu Perfil</span>
              </div>
              <span className={`text-[10px] ${telaAtiva === 'perfil' ? 'text-white/80' : 'text-slate-400'}`}>
                Dados & Senha
              </span>
            </button>

            {/* Item 3: Planos & Assinaturas */}
            <button
              onClick={() => { 
                mudarTela('planos'); 
              }}
              className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between text-xs font-semibold transition-all ${
                telaAtiva === 'planos'
                  ? 'bg-teal-700 text-white shadow-md shadow-teal-700/25'
                  : 'text-slate-700 dark:text-slate-200 hover:text-teal-950 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/[0.08]'
              }`}
            >
              <div className="flex items-center gap-3">
                <Crown className={`w-4 h-4 shrink-0 ${telaAtiva === 'planos' ? 'text-amber-300' : 'text-amber-500'}`} />
                <span>Planos & Assinatura</span>
              </div>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                telaAtiva === 'planos' 
                  ? 'bg-white/20 text-white' 
                  : 'bg-teal-500/15 text-teal-800 dark:text-teal-300'
              }`}>
                {obterRotuloPlano(usuarioAtual?.planoId, usuarioAtual?.email)}
              </span>
            </button>

            {/* Item 4: Área do Cliente (Portal do Paciente) */}
            <button
              onClick={() => { 
                if (typeof window !== 'undefined' && window.history) {
                  window.history.pushState({}, '', '/area-do-cliente');
                }
                setTelaAtiva('area-do-cliente');
                setMenuMobileAberto(false); 
              }}
              className="w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-teal-950 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/[0.08] transition-all"
            >
              <div className="flex items-center gap-3">
                <Heart className="w-4 h-4 shrink-0 text-teal-600 dark:text-teal-400" />
                <span>Portal do Paciente</span>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-medium bg-teal-500/10 text-teal-800 dark:text-teal-300">
                Área do Cliente
              </span>
            </button>

            {/* Item 5: Indique & Ganhe (Ganha 1 Mês Grátis por indicação) */}
            <button
              onClick={() => { 
                setModalIndiqueGanheAberto(true);
                setMenuMobileAberto(false); 
              }}
              className="w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-teal-950 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/[0.08] transition-all group"
            >
              <div className="flex items-center gap-3">
                <Gift className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400 group-hover:scale-110 transition-transform" />
                <span>Indique & Ganhe</span>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300">
                1 Mês Grátis
              </span>
            </button>
          </div>

          {/* SEÇÃO 4: ADMINISTRAÇÃO (visível SOMENTE para administradores) */}
          {ehAdmin && (
            <div className="space-y-1 animate-fadeIn">
              <span className="px-3 text-[10px] font-bold text-teal-900/70 dark:text-teal-300/70 uppercase tracking-wider block">
                ADMINISTRAÇÃO
              </span>

              {/* Item 1: Fotos do Atlas */}
              <button
                onClick={() => { 
                  setGerenciadorImagensAberto(true); 
                  setMenuMobileAberto(false); 
                }}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between text-xs font-semibold transition-all ${
                  gerenciadorImagensAberto
                    ? 'bg-teal-700 text-white shadow-md shadow-teal-700/25'
                    : 'text-slate-700 dark:text-slate-200 hover:text-teal-950 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/[0.08]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Images className="w-4 h-4 shrink-0 text-teal-600 dark:text-teal-400" />
                  <span>Fotos do Atlas</span>
                </div>
              </button>

              {/* Item 2: Indicações, Cupons & Influenciadores (Exclusivo Administrador) */}
              <button
                onClick={() => { 
                  setModalConfigIndicacoesAberto(true);
                  setMenuMobileAberto(false); 
                }}
                className="w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-teal-950 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/[0.08] transition-all group"
              >
                <div className="flex items-center gap-3">
                  <Percent className="w-4 h-4 shrink-0 text-teal-600 dark:text-teal-400 group-hover:scale-105 transition-transform" />
                  <span>Indicações & Cupons</span>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-teal-500/10 text-teal-800 dark:text-teal-300">
                  Kiwify
                </span>
              </button>

              {/* Item 3: Configurações de Planos e Links de Acesso (Exclusivo Administrador) */}
              <button
                onClick={() => {
                  setModalConfigPlanosAberto(true);
                  setMenuMobileAberto(false);
                }}
                className="w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-teal-950 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/[0.08] transition-all group"
              >
                <div className="flex items-center gap-3">
                  <Settings className="w-4 h-4 shrink-0 text-teal-600 dark:text-teal-400 group-hover:scale-105 transition-transform" />
                  <span>Configurações de Planos</span>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-teal-500/10 text-teal-800 dark:text-teal-300">
                  Admin
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Rodapé da Sidebar: Usuário Especialista & Alternador de Tema */}
        <div className="p-3.5 border-t border-teal-200/60 dark:border-teal-500/20 space-y-2.5">
          {/* Card do Usuário Logado ou Botão de Acesso */}
          {estaAutenticado && usuarioAtual ? (
            <div 
              onClick={() => mudarTela('perfil')}
              className="bg-white/80 dark:bg-white/[0.06] p-2.5 rounded-2xl flex items-center justify-between gap-2 shadow-xs cursor-pointer hover:border-teal-500/40 border border-teal-200/60 dark:border-teal-500/20 transition-colors group"
              title="Clique para acessar Meu Perfil, Espaço Clínico e Senha"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-teal-600 to-teal-800 text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
                  {iniciaisUsuario}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate leading-tight group-hover:text-teal-700 dark:group-hover:text-teal-400 transition-colors">
                    {usuarioAtual.nome}
                  </p>
                  <p className="text-[10px] text-teal-800/80 dark:text-teal-300/80 truncate leading-tight mt-0.5">
                    {usuarioAtual.nomeDoEspaco || usuarioAtual.clinica || usuarioAtual.titulo || 'Meu Perfil'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={async (e) => {
                  e.stopPropagation();
                  await logout();
                  mudarTela('login');
                }}
                className="p-1.5 rounded-xl bg-white/60 dark:bg-white/10 text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors shrink-0 cursor-pointer"
                title="Sair do Sistema"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => { setTelaAtiva('login'); setMenuMobileAberto(false); }}
              className="w-full p-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-all"
            >
              <User className="w-4 h-4" />
              <span>Acessar / Fazer Login</span>
            </button>
          )}

          {/* Alternador de Tema Escuro / Claro na Sidebar */}
          <button
            onClick={toggleTheme}
            className="w-full px-3 py-2 rounded-xl glass-button flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          >
            <div className="flex items-center gap-2">
              {isDark ? (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              )}
              <span>{isDark ? 'Modo Claro (Clean)' : 'Modo Noturno (Dark)'}</span>
            </div>
            <span className="text-[10px] text-slate-400 uppercase font-mono">
              {isDark ? 'Claro' : 'Escuro'}
            </span>
          </button>
        </div>
      </aside>

      {/* ========================================================================= */}
      {/* 2. ÁREA PRINCIPAL À DIREITA COM HEADER SUPERIOR FLUTUANTE */}
      {/* ========================================================================= */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-72 transition-all w-full max-w-full">
        {/* Topbar Superior em Vidro Fosco */}
        <header className="sticky top-0 z-40 glass-header flex flex-col w-full max-w-full min-w-0 shadow-xs">
          {/* Barra protetora para o topo em dispositivos móveis / notch PWA */}
          <div 
            className="lg:hidden w-full bg-white dark:bg-slate-900 border-b border-slate-200/50 dark:border-slate-800/60 shrink-0" 
            style={{ height: 'max(1.75rem, env(safe-area-inset-top, 28px))' }} 
          />
          <div className="px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2.5 sm:gap-4 w-full max-w-full min-w-0">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            {/* Botão Hamburger para Mobile */}
            <button
              type="button"
              onClick={() => setMenuMobileAberto(true)}
              className="lg:hidden p-2 rounded-xl glass-button text-slate-600 dark:text-slate-300 shrink-0 cursor-pointer"
              title="Abrir Menu Lateral"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Título da Tela Ativa */}
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">
                {telaAtiva === 'painel' && 'Meu Painel Clínico'}
                {telaAtiva === 'calendario' && 'Agenda & Calendário Clínico'}
                {telaAtiva === 'perfil' && 'Meu Perfil & Segurança'}
                {telaAtiva === 'anamnese' && 'Anamnese Digital & Formulários'}
                {telaAtiva === 'atlas' && 'Atlas de Tricoscopia'}
                {telaAtiva === 'caso' && (casoAtual ? casoAtual.nome : 'Ficha Clínica')}
                {telaAtiva === 'captura' && 'Tricoscopia'}
                {telaAtiva === 'pacientes' && 'Prontuário de Pacientes'}
                {telaAtiva === 'achados' && 'Evolução do Tratamento • Comparador Lado a Lado'}
                {telaAtiva === 'comparador' && 'Evolução do Tratamento • Comparador Lado a Lado'}
              </h2>
              <p className="text-[10px] text-slate-400 hidden sm:block truncate">
                Sistema Digital de Análise e Apoio Dermatológico
              </p>
            </div>
          </div>

          {/* Busca Rápida e Ações Rápidas à Direita */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Campo de Busca Global */}
            <form onSubmit={handleBuscar} className="relative w-24 sm:w-56 md:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={termoBuscaHeader}
                onChange={(e) => setTermoBuscaHeader(e.target.value)}
                placeholder="Pesquisar caso, paciente ou achado..."
                className="w-full glass-input pl-8 pr-3 py-1.5 text-xs placeholder:text-slate-400 placeholder:text-[11px]"
              />
              {termoBuscaHeader && (
                <button
                  type="button"
                  onClick={() => setTermoBuscaHeader('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </form>

            {/* Botão Notificações / Lembretes de Consultas */}
            <button
              type="button"
              onClick={() => setModalLembreteGlobalAberto(true)}
              className="w-8 h-8 rounded-xl glass-button flex items-center justify-center text-slate-600 dark:text-slate-300 relative shrink-0 cursor-pointer"
              title="Lembretes de Consultas Marcadas para Hoje"
            >
              <Bell className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              {agendamentosHojeApp.length > 0 && (
                <span className="w-2 h-2 rounded-full bg-teal-700 dark:bg-teal-400 absolute top-1.5 right-1.5 ring-2 ring-white dark:ring-slate-900 animate-pulse" />
              )}
            </button>

            {/* Botão de Planos & Assinatura no Header */}
            {estaAutenticado && (
              <button
                type="button"
                onClick={() => { mudarTela('planos'); }}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-button text-xs font-semibold text-teal-800 dark:text-teal-300 hover:border-teal-500/50 shrink-0 cursor-pointer"
                title="Gerenciar Assinatura e Planos"
              >
                <Crown className="w-3.5 h-3.5 text-amber-500" />
                <span>Planos</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-teal-500/15 text-teal-800 dark:text-teal-300 font-bold uppercase">
                  {obterRotuloPlano(usuarioAtual?.planoId, usuarioAtual?.email)}
                </span>
              </button>
            )}

            {/* Alternador de Tema no Header */}
            <button
              type="button"
              onClick={toggleTheme}
              className="w-8 h-8 rounded-xl glass-button flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0 cursor-pointer"
              title={isDark ? "Alternar para Modo Claro" : "Alternar para Modo Noturno"}
            >
              {isDark ? (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              )}
            </button>

            {/* Dropdown Rápido do Usuário */}
            {estaAutenticado && usuarioAtual && (
              <div ref={menuUsuarioRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuUsuarioAberto(prev => !prev);
                  }}
                  className="glass-button flex items-center gap-2 p-1 pr-2.5 rounded-2xl hover:scale-[1.01] transition-all cursor-pointer"
                  title="Menu do Especialista"
                  aria-expanded={menuUsuarioAberto}
                >
                  <div className="w-7 h-7 rounded-xl bg-gradient-to-br from-teal-600 to-teal-800 text-white font-bold text-[11px] flex items-center justify-center shrink-0 shadow-xs">
                    {iniciaisUsuario}
                  </div>
                  <div className="text-left hidden sm:block min-w-0 max-w-[100px]">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate leading-tight">
                      {primeiroNomeUsuario}
                    </p>
                  </div>
                  <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform duration-200 ${menuUsuarioAberto ? 'rotate-180' : ''}`} />
                </button>

                {menuUsuarioAberto && (
                  <div className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] glass-card p-2 z-50 animate-fadeIn text-xs space-y-1 shadow-2xl border border-teal-500/30">
                    <div className="p-2 border-b border-slate-200/60 dark:border-white/[0.08]">
                      <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">{usuarioAtual.nome}</p>
                      <p className="text-[10px] text-slate-400 truncate">{usuarioAtual.email}</p>
                      {usuarioAtual.registro && (
                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded-md glass-button text-[9px] font-mono text-slate-600 dark:text-slate-300">
                          {usuarioAtual.registro}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => { setMenuUsuarioAberto(false); mudarTela('painel'); }}
                      className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-white/60 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-300 flex items-center gap-2 font-medium transition-colors cursor-pointer"
                    >
                      <LayoutDashboard className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                      <span>Meu Painel Clínico</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => { setMenuUsuarioAberto(false); mudarTela('perfil'); }}
                      className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-teal-50 dark:hover:bg-teal-950/40 text-teal-900 dark:text-teal-200 flex items-center gap-2 font-semibold transition-colors cursor-pointer"
                    >
                      <User className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                      <span>Meu Perfil & Senha</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => { setMenuUsuarioAberto(false); mudarTela('planos'); }}
                      className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-white/60 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-300 flex items-center justify-between font-medium transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <Crown className="w-4 h-4 text-amber-500" />
                        <span>Planos & Assinatura</span>
                      </div>
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-teal-500/15 text-teal-800 dark:text-teal-300 font-bold uppercase">
                        {obterRotuloPlano(usuarioAtual?.planoId, usuarioAtual?.email)}
                      </span>
                    </button>

                    {ehAdmin && (
                      <button
                        type="button"
                        onClick={() => { setMenuUsuarioAberto(false); setModalStripeAbertoGlobal(true); }}
                        className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-white/60 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-300 flex items-center justify-between font-medium transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <CreditCard className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                          <span>Configurar Stripe</span>
                        </div>
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-teal-500/15 text-teal-800 dark:text-teal-300 font-bold">
                          Gateway
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => { setMenuUsuarioAberto(false); mudarTela('pacientes'); }}
                      className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-white/60 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-300 flex items-center gap-2 font-medium transition-colors cursor-pointer"
                    >
                      <Users className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                      <span>Meus Pacientes</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => { setMenuUsuarioAberto(false); mudarTela('login'); }}
                      className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-white/60 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-300 flex items-center gap-2 font-medium transition-colors cursor-pointer"
                    >
                      <UserCheck className="w-4 h-4 text-emerald-500" />
                      <span>Trocar de Especialista</span>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        setMenuUsuarioAberto(false);
                        await logout();
                        mudarTela('login');
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center gap-2 font-semibold border-t border-slate-200/60 dark:border-white/[0.08] pt-1.5 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-4 h-4 text-rose-500" />
                      <span>Sair do Sistema</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

        {/* BANNER INFORMATIVO PARA USUÁRIOS NO MODO GRATUITO DE DEMONSTRAÇÃO */}
        {estaAutenticado && !ehAdmin && usuarioAtual?.planoId === 'gratuito' && (
          <div className="bg-gradient-to-r from-amber-500/15 via-amber-600/10 to-teal-500/10 border-b border-amber-500/30 px-3 sm:px-6 py-2.5 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200 min-w-0">
              <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="truncate sm:whitespace-normal">
                <strong>Modo Demonstração (Gratuito):</strong> Navegue livremente para conhecer os recursos. Para cadastrar pacientes, agendamentos e salvar exames, ative sua assinatura.
              </span>
            </div>
            <button
              onClick={() => {
                navegarPara('planos');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <span>Escolher Plano</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* BANNER DE PLANO EXPIRADO (dados preservados, novos registros bloqueados) */}
        {estaAutenticado && !ehAdmin && planoExpirado(usuarioAtual) && (
          <div className="bg-gradient-to-r from-rose-500/15 via-amber-500/10 to-teal-500/10 border-b border-rose-500/30 px-3 sm:px-6 py-2.5 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200 min-w-0">
              <Bell className="w-4 h-4 text-rose-500 shrink-0" />
              <span className="truncate sm:whitespace-normal">
                <strong>Seu plano expirou{usuarioAtual?.planoValidade ? ` em ${new Date(usuarioAtual.planoValidade).toLocaleDateString('pt-BR')}` : ''}.</strong>{' '}
                Seus pacientes e registros continuam aqui para consulta, mas novos cadastros estão pausados até renovar.
              </span>
            </div>
            <button
              onClick={() => {
                navegarPara('planos');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <span>Renovar plano</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* BARRA DO FLUXO CLÍNICO GUIADO (PASSO 1: PACIENTE -> PASSO 2: ANAMNESE -> PASSO 3: TRICOSCOPIA) */}
        {estaAutenticado && pacienteVisivel !== null && (
          <FluxoClinicoStepper
            passoAtual={passoAtualFluxo}
            pacienteAtivo={pacienteVisivel}
            onNavegarPasso={handleNavegarPassoFluxo}
            onTrocarPaciente={() => {
              navegarPara('pacientes');
              setSinalSeletorNovaConsulta((n) => n + 1);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onLimparPacienteAtivo={() => handleEncerrarAtendimento(false)}
            onFinalizarConsulta={() => {
              if (pacienteVisivel) {
                setDadosFechamentoConsulta({ paciente: pacienteVisivel });
                setModalFechamentoConsultaAberto(true);
              }
            }}
          />
        )}

        {/* Conteúdo Principal Dinâmico Conforme Tela Ativa */}
        <main className="flex-1 pb-16 w-full max-w-full min-w-0">
          {telaAtiva === 'painel' && (
            <PainelUsuarioView
              onNavegarPara={(tela) => {
                mudarTela(tela);
              }}
              onSelecionarPaciente={(paciente) => {
                handleIniciarCapturaPaciente({ id: paciente.id, nome: paciente.nome });
              }}
              onCarregarSessaoNaBancada={(sessionId) => {
                handleCarregarSessaoNaBancada(sessionId);
              }}
              onSelecionarCasoAtlas={(casoId) => {
                handleAbrirCaso(casoId);
              }}
            />
          )}

          {telaAtiva === 'perfil' && (
            <MeuPerfilView
              onVoltarParaPainel={() => {
                mudarTela('painel');
              }}
              onNavegarParaPlanos={() => {
                mudarTela('planos');
              }}
              onAbrirIndiqueGanhe={() => {
                setModalIndiqueGanheAberto(true);
              }}
            />
          )}

          {telaAtiva === 'planos' && (
            <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6">
              <PlanosView onAbrirIndiqueGanhe={() => setModalIndiqueGanheAberto(true)} />
            </div>
          )}

          {telaAtiva === 'calendario' && (
            <CalendarioView
              onVoltarParaPainel={() => {
                mudarTela('painel');
              }}
              onIniciarExamePaciente={handleIniciarCapturaPaciente}
              onIniciarAnamnesePaciente={handleIniciarAnamnesePaciente}
            />
          )}

          {telaAtiva === 'anamnese' && (
            <AnamneseView
              key={`anamnese-${pacienteVisivelNaConsulta(pacienteParaAnamnese, consultaAbertaNestaSessao)?.id || 'sem-paciente'}-${consultaNonce}`}
              pacientePreSelecionado={pacienteVisivelNaConsulta(pacienteParaAnamnese, consultaAbertaNestaSessao) as any}
              onVoltarParaPainel={() => {
                mudarTela('painel');
              }}
              onSelecionarPaciente={(paciente) => {
                handleDefinirPacienteAtivo(paciente);
              }}
              onAvancarParaTricoscopia={(paciente) => {
                handleDefinirPacienteAtivo(paciente);
                setModoBancadaAtual('registro');
                mudarTela('captura');
              }}
              onNavegarParaPlanos={() => {
                mudarTela('planos');
              }}
            />
          )}

          {telaAtiva === 'atlas' && (
            <AtlasGridView
              onSelecionarCaso={handleAbrirCaso}
              onAbrirAchado={handleAbrirAchado}
              onAbrirComparacao={handleAbrirComparacao}
              onAbrirGerenciadorImagens={ehAdmin ? () => setGerenciadorImagensAberto(true) : undefined}
              termoBuscaGlobal={termoBuscaHeader}
              onLimparBuscaGlobal={() => setTermoBuscaHeader('')}
              onNavegarParaPlanos={() => mudarTela('planos')}
            />
          )}

          {telaAtiva === 'caso' && casoAtual && (
            <FichaCasoView
              caso={casoAtual}
              onVoltar={handleVoltarAtlas}
              onSelecionarCaso={handleAbrirCaso}
              onAbrirComparacao={handleAbrirComparacao}
              onAbrirAchado={handleAbrirAchado}
              onNavegarParaPlanos={() => mudarTela('planos')}
            />
          )}

          {telaAtiva === 'captura' && (
            <MinhaCapturaView
              key={`captura-${pacienteVisivelNaConsulta(pacienteSelecionadoParaCaptura, consultaAbertaNestaSessao)?.id || 'sem-paciente'}-${consultaNonce}`}
              onSelecionarCaso={handleAbrirCaso}
              pacienteInicial={pacienteVisivelNaConsulta(pacienteSelecionadoParaCaptura, consultaAbertaNestaSessao)}
              sessaoInicialId={sessaoSelecionadaParaBancadaId}
              onLimparSessaoInicial={() => setSessaoSelecionadaParaBancadaId(null)}
              modoInicial={modoBancadaAtual}
              onMudarModoBancada={(modo) => setModoBancadaAtual(modo)}
              onNavegarParaAnamnese={() => {
                mudarTela('anamnese');
              }}
              onNavegarParaPacientes={() => {
                mudarTela('pacientes');
              }}
            />
          )}

          {(telaAtiva === 'pacientes' || telaAtiva === 'comparador' || telaAtiva === 'achados') && (
            <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6">
              <PacientesView
                pacienteAtivoId={pacienteVisivel?.id || null}
                onDefinirPacienteAtivo={handleDefinirPacienteAtivo}
                onIniciarNovaConsulta={handleIniciarNovaConsulta}
                onEncerrarAtendimento={handleEncerrarAtendimento}
                sinalSeletorNovaConsulta={sinalSeletorNovaConsulta}
                onConsumirSinalSeletor={() => setSinalSeletorNovaConsulta(0)}
                onIniciarCapturaPaciente={handleIniciarCapturaPaciente}
                onIniciarAnamnese={(paciente) => handleIniciarAnamnesePaciente(paciente)}
                onCarregarSessaoNaBancada={handleCarregarSessaoNaBancada}
                abaInicial={(telaAtiva === 'comparador' || telaAtiva === 'achados') ? 'comparador' : undefined}
                onNavegarParaPlanos={() => {
                  setTelaAtiva('planos');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            </div>
          )}
        </main>

        {/* Rodapé Clínico Discreto e Profissional estilo Glass */}
        <footer className="border-t border-slate-200/60 dark:border-white/[0.06] glass-header py-6 px-4 sm:px-6 pb-12 text-xs text-slate-500 dark:text-slate-400 transition-colors">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <span className="text-slate-700 dark:text-slate-300 font-medium">TricoCalazans</span>
              <span className="text-slate-400">· Suporte Clínico & Dermatoscopia Digital</span>
            </div>
            <p className="text-[11px] text-slate-400">
              Apoio visual à consulta e raciocínio dermatológico.
            </p>
          </div>
        </footer>
      </div>

      {/* Rodapé Fixo em Todas as Telas */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-slate-900/80 dark:bg-black/80 backdrop-blur-md text-slate-400 py-1 px-4 text-center text-[10px] font-mono border-t border-white/[0.06] pointer-events-none">
        Material de apoio educacional e clínico. Não substitui avaliação médica presencial.
      </div>

      {/* Modal Gerenciador de Imagens do Atlas (Apenas Administrador) */}
      {ehAdmin && (
        <GerenciadorImagensModal
          isOpen={gerenciadorImagensAberto}
          onClose={() => setGerenciadorImagensAberto(false)}
          onAbrirCaso={handleAbrirCaso}
        />
      )}

      {/* Pop-up Global de Lembrete de Consultas Marcadas para Hoje */}
      <LembreteConsultaModal
        isOpen={modalLembreteGlobalAberto}
        onClose={() => setModalLembreteGlobalAberto(false)}
        agendamentosHoje={agendamentosHojeApp}
        onIniciarAtendimento={(ag) => {
          handleIniciarCapturaPaciente({ id: ag.pacienteId, nome: ag.pacienteNome });
        }}
        onNavegarParaCalendario={() => {
          setTelaAtiva('calendario');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onAtualizarStatus={handleAtualizarStatusAgendamento}
      />

      {/* Notificação Toast Flutuante de Retorno do Stripe Checkout */}
      {toastStripeMensagem && (
        <div className="fixed bottom-6 right-6 z-50 max-w-md animate-bounce-subtle">
          <div className={`p-4 rounded-2xl shadow-2xl flex items-center justify-between gap-3 text-xs font-semibold ${
            toastStripeMensagem.tipo === 'sucesso'
              ? 'bg-emerald-600 text-white shadow-emerald-700/30'
              : 'bg-slate-800 text-white shadow-slate-900/30'
          }`}>
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{toastStripeMensagem.texto}</span>
            </div>
            <button
              onClick={() => setToastStripeMensagem(null)}
              className="p-1 hover:bg-white/20 rounded-lg text-white shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Modal Global de Configuração do Stripe */}
      <ModalConfigurarStripe
        isOpen={modalStripeAbertoGlobal}
        onClose={() => setModalStripeAbertoGlobal(false)}
        onAbrirCheckoutTeste={() => setTelaAtiva('planos')}
      />

      {/* Modal Global de Configuração de Indicações e Influenciadores (Apenas Administrador) */}
      {ehAdmin && (
        <ModalConfigurarIndicacoes
          isOpen={modalConfigIndicacoesAberto}
          onClose={() => setModalConfigIndicacoesAberto(false)}
        />
      )}

      {/* Modal de Configurações de Planos e Links de Acesso (Apenas Administrador) */}
      {ehAdmin && (
        <ModalConfigurarPlanos
          isOpen={modalConfigPlanosAberto}
          onClose={() => setModalConfigPlanosAberto(false)}
        />
      )}

      {/* Toast do resgate de convite de campanha */}
      {toastConvite && (
        <div className="fixed bottom-6 right-6 z-50 max-w-md animate-bounce-subtle">
          <div className={`p-4 rounded-2xl shadow-2xl flex items-center justify-between gap-3 text-xs font-semibold ${
            toastConvite.tipo === 'sucesso'
              ? 'bg-emerald-600 text-white shadow-emerald-700/30'
              : 'bg-slate-800 text-white shadow-slate-900/30'
          }`}>
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{toastConvite.texto}</span>
            </div>
            <button
              onClick={() => setToastConvite(null)}
              className="p-1 hover:bg-white/20 rounded-lg text-white shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Modal Global do Programa Indique & Ganhe (Todos os Usuários) */}
      <ModalIndiqueGanhe
        isOpen={modalIndiqueGanheAberto}
        onClose={() => setModalIndiqueGanheAberto(false)}
      />

      {/* Modal Global de Fechamento de Consulta em 1 Clique (Resumo Integrado) */}
      {modalFechamentoConsultaAberto && (dadosFechamentoConsulta?.paciente || pacienteVisivel) && (
        <ModalFechamentoConsulta
          aberto={modalFechamentoConsultaAberto}
          onFechar={() => {
            setModalFechamentoConsultaAberto(false);
            setDadosFechamentoConsulta(null);
          }}
          paciente={dadosFechamentoConsulta?.paciente || (pacienteVisivel as Paciente)}
          profissional={usuarioAtual}
          consultaExistente={dadosFechamentoConsulta?.consultaExistente}
          fotosIniciais={dadosFechamentoConsulta?.fotosIniciais}
          metricasIniciais={dadosFechamentoConsulta?.metricasIniciais}
          onConsultaConcluida={(_cons) => {
            setModalFechamentoConsultaAberto(false);
            setDadosFechamentoConsulta(null);
            handleEncerrarAtendimento(true);
          }}
        />
      )}

      <GuiaPagina telaAtiva={telaAtiva} />

      {/* Toast de Prevenção de Fechamento Acidental (Botão Voltar em Dispositivos Móveis) */}
      {toastAvisoVoltar && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-stone-900/95 dark:bg-slate-800/95 text-white text-xs font-semibold px-4 py-2.5 rounded-full shadow-2xl border border-white/20 backdrop-blur-md animate-fadeIn flex items-center gap-2">
          <span>{toastAvisoVoltar}</span>
        </div>
      )}
    </div>
  );
}
