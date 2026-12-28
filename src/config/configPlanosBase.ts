import { ehAdminEmail } from './admins';

/**
 * Base pura (sem Firebase) da configuração editável de planos.
 * Usada pelo cliente, pelos gates de acesso e pelo servidor (server.ts).
 *
 * Os padrões abaixo reproduzem EXATAMENTE o comportamento que estava
 * fixo no código antes da tela "Configurações de Planos" do admin:
 * - Degustação: R$ 5,00 / 7 dias / 1 paciente / sem Atlas, Portal e exames
 * - Mensal: R$ 69,90 / 30 dias / pacientes ilimitados / Atlas sim, Portal não
 * - Anual: R$ 598,80 no ciclo (12x de R$ 49,90) / 365 dias / tudo liberado,
 *   incluindo Portal do Paciente e IA de exames (40 leituras/mês)
 */

export type PlanoIdConfiguravel = 'degustacao' | 'mensal' | 'anual';

export interface RecursosPlano {
  atlas: boolean;
  portalPaciente: boolean;
  examesManual: boolean;
  examesIa: boolean;
  /** Leituras de laudo por IA por mês (0 = sem IA). */
  limiteIaMes: number;
  comparadorAvancado: boolean;
  laudoSemMarca: boolean;
  modelosPersonalizados: boolean;
  suportePrioritario: boolean;
}

export interface ConfigPlano {
  id: PlanoIdConfiguravel;
  nome: string;
  /** Preço cobrado no ciclo, em reais (anual = total do ciclo). */
  preco: number;
  diasValidade: number;
  /** null = pacientes ilimitados. */
  limitePacientes: number | null;
  recursos: RecursosPlano;
}

export type ConfigsPlanos = Record<PlanoIdConfiguravel, ConfigPlano>;

export const PLANOS_CONFIGURAVEIS: PlanoIdConfiguravel[] = ['degustacao', 'mensal', 'anual'];

export const CONFIG_PLANOS_PADRAO: ConfigsPlanos = {
  degustacao: {
    id: 'degustacao',
    nome: 'Plano Degustação (7 Dias)',
    preco: 5.0,
    diasValidade: 7,
    limitePacientes: 1,
    recursos: {
      atlas: false,
      portalPaciente: false,
      examesManual: false,
      examesIa: false,
      limiteIaMes: 0,
      comparadorAvancado: true,
      laudoSemMarca: true,
      modelosPersonalizados: true,
      suportePrioritario: false
    }
  },
  mensal: {
    id: 'mensal',
    nome: 'Plano Mensal',
    preco: 69.9,
    diasValidade: 30,
    limitePacientes: null,
    recursos: {
      atlas: true,
      portalPaciente: false,
      examesManual: true,
      examesIa: false,
      limiteIaMes: 0,
      comparadorAvancado: true,
      laudoSemMarca: true,
      modelosPersonalizados: true,
      suportePrioritario: false
    }
  },
  anual: {
    id: 'anual',
    nome: 'Plano Anual',
    preco: 598.8,
    diasValidade: 365,
    limitePacientes: null,
    recursos: {
      atlas: true,
      portalPaciente: true,
      examesManual: true,
      examesIa: true,
      limiteIaMes: 40,
      comparadorAvancado: true,
      laudoSemMarca: true,
      modelosPersonalizados: true,
      suportePrioritario: true
    }
  }
};

/** Recursos dos planos legados/fixos que não são editáveis na tela do admin. */
const RECURSOS_LEGADOS: Record<string, RecursosPlano> = {
  gratuito: {
    atlas: false, portalPaciente: false, examesManual: false, examesIa: false,
    limiteIaMes: 0, comparadorAvancado: false, laudoSemMarca: false,
    modelosPersonalizados: false, suportePrioritario: false
  },
  pro: {
    atlas: true, portalPaciente: false, examesManual: true, examesIa: false,
    limiteIaMes: 0, comparadorAvancado: true, laudoSemMarca: true,
    modelosPersonalizados: true, suportePrioritario: false
  },
  master: {
    atlas: true, portalPaciente: true, examesManual: true, examesIa: true,
    limiteIaMes: 40, comparadorAvancado: true, laudoSemMarca: true,
    modelosPersonalizados: true, suportePrioritario: true
  }
};

export function clonarConfigPlano(config: ConfigPlano): ConfigPlano {
  return { ...config, recursos: { ...config.recursos } };
}

export function clonarConfigsPadrao(): ConfigsPlanos {
  return {
    degustacao: clonarConfigPlano(CONFIG_PLANOS_PADRAO.degustacao),
    mensal: clonarConfigPlano(CONFIG_PLANOS_PADRAO.mensal),
    anual: clonarConfigPlano(CONFIG_PLANOS_PADRAO.anual)
  };
}

function numeroValido(valor: unknown, minimo: number, maximo: number): number | undefined {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return undefined;
  if (valor < minimo || valor > maximo) return undefined;
  return valor;
}

function inteiroValido(valor: unknown, minimo: number, maximo: number): number | undefined {
  const n = numeroValido(valor, minimo, maximo);
  return n === undefined ? undefined : Math.round(n);
}

const CAMPOS_BOOLEANOS: (keyof RecursosPlano)[] = [
  'atlas', 'portalPaciente', 'examesManual', 'examesIa',
  'comparadorAvancado', 'laudoSemMarca', 'modelosPersonalizados', 'suportePrioritario'
];

/** Mescla recursos parciais (banco/campanha) sobre uma base, validando tipos. */
export function mesclarRecursos(base: RecursosPlano, parcial: unknown): RecursosPlano {
  const recursos: RecursosPlano = { ...base };
  if (!parcial || typeof parcial !== 'object') return recursos;
  const dados = parcial as Record<string, unknown>;
  for (const campo of CAMPOS_BOOLEANOS) {
    if (typeof dados[campo] === 'boolean') {
      (recursos[campo] as boolean) = dados[campo] as boolean;
    }
  }
  const limiteIa = inteiroValido(dados.limiteIaMes, 0, 100000);
  if (limiteIa !== undefined) recursos.limiteIaMes = limiteIa;
  return recursos;
}

/** Mescla um documento parcial de config sobre o padrão do plano. */
export function mesclarConfigPlano(padrao: ConfigPlano, parcial: unknown): ConfigPlano {
  const config = clonarConfigPlano(padrao);
  if (!parcial || typeof parcial !== 'object') return config;
  const dados = parcial as Record<string, unknown>;

  if (typeof dados.nome === 'string' && dados.nome.trim()) {
    config.nome = dados.nome.trim().slice(0, 120);
  }
  const preco = numeroValido(dados.preco, 0, 1000000);
  if (preco !== undefined) config.preco = preco;
  const dias = inteiroValido(dados.diasValidade, 1, 3650);
  if (dias !== undefined) config.diasValidade = dias;
  if (dados.limitePacientes === null) {
    config.limitePacientes = null;
  } else {
    const limite = inteiroValido(dados.limitePacientes, 0, 1000000);
    if (limite !== undefined) config.limitePacientes = limite;
  }
  config.recursos = mesclarRecursos(config.recursos, dados.recursos);
  return config;
}

/** Mescla os documentos lidos do Firestore sobre os padrões. */
export function mesclarConfigsPlanos(parciais?: Record<string, unknown> | null): ConfigsPlanos {
  const configs = clonarConfigsPadrao();
  if (!parciais) return configs;
  for (const planoId of PLANOS_CONFIGURAVEIS) {
    if (parciais[planoId] !== undefined) {
      configs[planoId] = mesclarConfigPlano(CONFIG_PLANOS_PADRAO[planoId], parciais[planoId]);
    }
  }
  return configs;
}

export function ehPlanoConfiguravel(planoId?: string | null): planoId is PlanoIdConfiguravel {
  return planoId === 'degustacao' || planoId === 'mensal' || planoId === 'anual';
}

/**
 * Plano vencido: validade no passado com status ativo/trial, ou status já
 * marcado como 'expirado'. Admin e plano gratuito nunca expiram.
 * Sem planoValidade gravada, não há como vencer (comportamento anterior).
 */
export function planoExpirado(usuario: any, agora: Date = new Date()): boolean {
  if (!usuario) return false;
  if (ehAdminEmail(usuario.email)) return false;
  const plano = String(usuario.planoId || '').toLowerCase().trim();
  if (!plano || plano === 'gratuito' || plano === 'master') return false;
  const status = String(usuario.planoStatus || 'trial').toLowerCase().trim();
  if (status === 'expirado') return true;
  if (status !== 'ativo' && status !== 'trial') return false;
  if (!usuario.planoValidade) return false;
  const validade = new Date(usuario.planoValidade).getTime();
  if (!Number.isFinite(validade)) return false;
  return validade < agora.getTime();
}

/**
 * Snapshot da campanha de convite gravado no usuário no resgate.
 * Só vale enquanto o método do plano for 'convite' — se a pessoa assinar
 * um plano pago depois, o snapshot antigo é ignorado pelos gates.
 */
export function snapshotCampanhaAtivo(usuario: any): boolean {
  return !!usuario
    && usuario.planoMetodo === 'convite'
    && !!usuario.planoRecursos
    && typeof usuario.planoRecursos === 'object';
}

/** Recursos efetivos do usuário: snapshot da campanha > config do plano > legado. */
export function recursosDoUsuario(usuario: any, configs?: ConfigsPlanos | null): RecursosPlano {
  const plano = String(usuario?.planoId || 'gratuito').toLowerCase().trim();
  let base: RecursosPlano;
  if (ehPlanoConfiguravel(plano)) {
    base = (configs || CONFIG_PLANOS_PADRAO)[plano].recursos;
  } else {
    base = RECURSOS_LEGADOS[plano] || RECURSOS_LEGADOS.gratuito;
  }
  if (snapshotCampanhaAtivo(usuario)) {
    const recursos = mesclarRecursos(base, usuario.planoRecursos);
    // Campanha de convite (15 vagas): Atlas Clínico liberado para quem
    // resgatou o link, inclusive quem entrou antes desta liberação e
    // tem atlas=false congelado no snapshot do perfil. Vale só para
    // planoMetodo 'convite'; gratuito e degustação paga não mudam.
    recursos.atlas = true;
    return recursos;
  }
  return { ...base };
}

export function recursoLiberado(
  usuario: any,
  recurso: Exclude<keyof RecursosPlano, 'limiteIaMes'>,
  configs?: ConfigsPlanos | null
): boolean {
  return recursosDoUsuario(usuario, configs)[recurso] === true;
}

/** Limite de NOVOS pacientes (Infinity = ilimitado). Expirado/cancelado = 0. */
export function limitePacientesDoUsuario(usuario: any, configs?: ConfigsPlanos | null): number {
  if (!usuario) return 0;
  if (ehAdminEmail(usuario.email)) return Infinity;
  const plano = String(usuario.planoId || '').toLowerCase().trim();
  if (plano === 'master') return Infinity;
  if (!plano || plano === 'gratuito') return 0;
  if (planoExpirado(usuario)) return 0;
  const status = String(usuario.planoStatus || 'trial').toLowerCase().trim();
  if (status === 'cancelado' || status === 'expirado') return 0;

  if (snapshotCampanhaAtivo(usuario) && usuario.planoLimitePacientes !== undefined) {
    if (usuario.planoLimitePacientes === null) return Infinity;
    const limiteSnapshot = inteiroValido(usuario.planoLimitePacientes, 0, 1000000);
    if (limiteSnapshot !== undefined) return limiteSnapshot;
  }

  if (ehPlanoConfiguravel(plano)) {
    const limite = (configs || CONFIG_PLANOS_PADRAO)[plano].limitePacientes;
    return limite === null ? Infinity : limite;
  }
  return Infinity;
}

/** Limite mensal de leituras de IA do usuário (0 = sem IA). */
export function limiteIaDoUsuario(usuario: any, configs?: ConfigsPlanos | null): number {
  if (!usuario) return 0;
  if (ehAdminEmail(usuario.email)) return 9999;
  if (planoExpirado(usuario)) return 0;
  const status = String(usuario.planoStatus || 'trial').toLowerCase().trim();
  if (status === 'cancelado' || status === 'expirado') return 0;
  const recursos = recursosDoUsuario(usuario, configs);
  if (!recursos.examesIa) return 0;
  return recursos.limiteIaMes;
}
