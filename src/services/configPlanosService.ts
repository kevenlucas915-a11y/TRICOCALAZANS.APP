import { useEffect, useState } from 'react';
import { collection, doc, getDocs, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import {
  ConfigPlano,
  ConfigsPlanos,
  PlanoIdConfiguravel,
  PLANOS_CONFIGURAVEIS,
  clonarConfigsPadrao,
  mesclarConfigPlano,
  mesclarConfigsPlanos
} from '../config/configPlanosBase';

/**
 * Configuração editável de planos (coleção configuracoes_planos/{planoId}).
 * Leitura com fallback para os padrões do código: se o documento não
 * existir ou a leitura falhar, o app continua com o comportamento atual.
 */

export const COLECAO_CONFIG_PLANOS = 'configuracoes_planos';

export interface ResultadoConfigPlanos {
  configs: ConfigsPlanos;
  /** 'banco' quando ao menos um documento foi lido; senão padrões do código. */
  fonte: 'banco' | 'padrao';
  erro?: string;
}

let cache: ResultadoConfigPlanos = { configs: clonarConfigsPadrao(), fonte: 'padrao' };
let promessaCarga: Promise<ResultadoConfigPlanos> | null = null;
const ouvintes = new Set<(resultado: ResultadoConfigPlanos) => void>();

function notificar() {
  ouvintes.forEach((ouvinte) => ouvinte(cache));
}

export function obterConfigPlanosCache(): ResultadoConfigPlanos {
  return cache;
}

export async function carregarConfigPlanos(forcar = false): Promise<ResultadoConfigPlanos> {
  if (promessaCarga && !forcar) return promessaCarga;
  promessaCarga = (async () => {
    try {
      const snapshot = await getDocs(collection(db, COLECAO_CONFIG_PLANOS));
      const parciais: Record<string, unknown> = {};
      snapshot.forEach((documento) => {
        parciais[documento.id] = documento.data();
      });
      const temDocumento = PLANOS_CONFIGURAVEIS.some((planoId) => parciais[planoId] !== undefined);
      cache = {
        configs: mesclarConfigsPlanos(parciais),
        fonte: temDocumento ? 'banco' : 'padrao'
      };
    } catch (erro: any) {
      // Sem config no banco (ou sem permissão/rede), o app segue nos padrões
      console.warn('Não foi possível carregar configuracoes_planos; usando padrões:', erro);
      cache = {
        configs: cache.configs,
        fonte: cache.fonte,
        erro: 'Não foi possível carregar as configurações de planos do banco. Exibindo os valores padrão.'
      };
    }
    notificar();
    return cache;
  })();
  try {
    return await promessaCarga;
  } finally {
    promessaCarga = null;
  }
}

/** Salva a configuração de um plano. Só resolve após o banco confirmar. */
export async function salvarConfigPlano(planoId: PlanoIdConfiguravel, config: ConfigPlano): Promise<ConfigsPlanos> {
  const limpa = mesclarConfigPlano(config, config);
  await setDoc(doc(db, COLECAO_CONFIG_PLANOS, planoId), {
    ...limpa,
    id: planoId,
    updatedAt: new Date().toISOString()
  });
  cache = {
    configs: { ...cache.configs, [planoId]: limpa },
    fonte: 'banco'
  };
  notificar();
  return cache.configs;
}

/** Restaura os três planos para os padrões do código, gravando no banco. */
export async function restaurarConfigPlanosPadrao(): Promise<ConfigsPlanos> {
  const padroes = clonarConfigsPadrao();
  for (const planoId of PLANOS_CONFIGURAVEIS) {
    await setDoc(doc(db, COLECAO_CONFIG_PLANOS, planoId), {
      ...padroes[planoId],
      updatedAt: new Date().toISOString()
    });
  }
  cache = { configs: padroes, fonte: 'banco' };
  notificar();
  return cache.configs;
}

/** Hook de leitura da config de planos, com cache e atualização após salvar. */
export function useConfigPlanos() {
  const [resultado, setResultado] = useState<ResultadoConfigPlanos>(cache);
  const [carregando, setCarregando] = useState<boolean>(cache.fonte === 'padrao');

  useEffect(() => {
    let ativo = true;
    const ouvinte = (novo: ResultadoConfigPlanos) => {
      if (ativo) setResultado(novo);
    };
    ouvintes.add(ouvinte);
    carregarConfigPlanos()
      .then((carregado) => {
        if (ativo) setResultado(carregado);
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
      ouvintes.delete(ouvinte);
    };
  }, []);

  return {
    configs: resultado.configs,
    fonte: resultado.fonte,
    erroCarga: resultado.erro,
    carregando,
    recarregar: () => carregarConfigPlanos(true)
  };
}
