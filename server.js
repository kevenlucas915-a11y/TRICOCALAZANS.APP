var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// server.ts
import express from "express";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";
import Stripe from "stripe";
import fs3 from "fs";
import { randomBytes, timingSafeEqual } from "crypto";

// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "secret-watch-txfhk",
  appId: "1:539182657871:web:762e358fcf814bb6cbd53a",
  apiKey: "AIzaSyBbOBEFTJP0DkEQs2Vq23bUkzGLtZQNMmI",
  authDomain: "secret-watch-txfhk.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-92b38765-5936-411f-850b-16b0a072959b",
  storageBucket: "secret-watch-txfhk.firebasestorage.app",
  messagingSenderId: "539182657871",
  measurementId: "",
  oAuthClientId: "539182657871-rjhaoja0jd32h3q751hanrug70c70t5a.apps.googleusercontent.com",
  recaptchaSiteKey: ""
};

// src/config/admins.ts
var ADMIN_EMAILS = [
  "kevenlucas915@gmail.com",
  "damiana30@iclou.com",
  "damiana30@icloud.com"
];
function ehAdminEmail(email) {
  if (!email || typeof email !== "string") return false;
  const limpo = email.toLowerCase().trim();
  return ADMIN_EMAILS.some((adm) => adm.toLowerCase().trim() === limpo);
}

// src/config/configPlanosBase.ts
var PLANOS_CONFIGURAVEIS = ["degustacao", "mensal", "anual"];
var CONFIG_PLANOS_PADRAO = {
  degustacao: {
    id: "degustacao",
    nome: "Plano Degusta\xE7\xE3o (7 Dias)",
    preco: 5,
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
    id: "mensal",
    nome: "Plano Mensal",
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
    id: "anual",
    nome: "Plano Anual",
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
var RECURSOS_LEGADOS = {
  gratuito: {
    atlas: false,
    portalPaciente: false,
    examesManual: false,
    examesIa: false,
    limiteIaMes: 0,
    comparadorAvancado: false,
    laudoSemMarca: false,
    modelosPersonalizados: false,
    suportePrioritario: false
  },
  pro: {
    atlas: true,
    portalPaciente: false,
    examesManual: true,
    examesIa: false,
    limiteIaMes: 0,
    comparadorAvancado: true,
    laudoSemMarca: true,
    modelosPersonalizados: true,
    suportePrioritario: false
  },
  master: {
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
};
function clonarConfigPlano(config) {
  return { ...config, recursos: { ...config.recursos } };
}
function clonarConfigsPadrao() {
  return {
    degustacao: clonarConfigPlano(CONFIG_PLANOS_PADRAO.degustacao),
    mensal: clonarConfigPlano(CONFIG_PLANOS_PADRAO.mensal),
    anual: clonarConfigPlano(CONFIG_PLANOS_PADRAO.anual)
  };
}
function numeroValido(valor, minimo, maximo) {
  if (typeof valor !== "number" || !Number.isFinite(valor)) return void 0;
  if (valor < minimo || valor > maximo) return void 0;
  return valor;
}
function inteiroValido(valor, minimo, maximo) {
  const n = numeroValido(valor, minimo, maximo);
  return n === void 0 ? void 0 : Math.round(n);
}
var CAMPOS_BOOLEANOS = [
  "atlas",
  "portalPaciente",
  "examesManual",
  "examesIa",
  "comparadorAvancado",
  "laudoSemMarca",
  "modelosPersonalizados",
  "suportePrioritario"
];
function mesclarRecursos(base, parcial) {
  const recursos = { ...base };
  if (!parcial || typeof parcial !== "object") return recursos;
  const dados = parcial;
  for (const campo of CAMPOS_BOOLEANOS) {
    if (typeof dados[campo] === "boolean") {
      recursos[campo] = dados[campo];
    }
  }
  const limiteIa = inteiroValido(dados.limiteIaMes, 0, 1e5);
  if (limiteIa !== void 0) recursos.limiteIaMes = limiteIa;
  return recursos;
}
function mesclarConfigPlano(padrao, parcial) {
  const config = clonarConfigPlano(padrao);
  if (!parcial || typeof parcial !== "object") return config;
  const dados = parcial;
  if (typeof dados.nome === "string" && dados.nome.trim()) {
    config.nome = dados.nome.trim().slice(0, 120);
  }
  const preco = numeroValido(dados.preco, 0, 1e6);
  if (preco !== void 0) config.preco = preco;
  const dias = inteiroValido(dados.diasValidade, 1, 3650);
  if (dias !== void 0) config.diasValidade = dias;
  if (dados.limitePacientes === null) {
    config.limitePacientes = null;
  } else {
    const limite = inteiroValido(dados.limitePacientes, 0, 1e6);
    if (limite !== void 0) config.limitePacientes = limite;
  }
  config.recursos = mesclarRecursos(config.recursos, dados.recursos);
  return config;
}
function mesclarConfigsPlanos(parciais) {
  const configs = clonarConfigsPadrao();
  if (!parciais) return configs;
  for (const planoId of PLANOS_CONFIGURAVEIS) {
    if (parciais[planoId] !== void 0) {
      configs[planoId] = mesclarConfigPlano(CONFIG_PLANOS_PADRAO[planoId], parciais[planoId]);
    }
  }
  return configs;
}
function ehPlanoConfiguravel(planoId) {
  return planoId === "degustacao" || planoId === "mensal" || planoId === "anual";
}
function planoExpirado(usuario, agora = /* @__PURE__ */ new Date()) {
  if (!usuario) return false;
  if (ehAdminEmail(usuario.email)) return false;
  const plano = String(usuario.planoId || "").toLowerCase().trim();
  if (!plano || plano === "gratuito" || plano === "master") return false;
  const status = String(usuario.planoStatus || "trial").toLowerCase().trim();
  if (status === "expirado") return true;
  if (status !== "ativo" && status !== "trial") return false;
  if (!usuario.planoValidade) return false;
  const validade = new Date(usuario.planoValidade).getTime();
  if (!Number.isFinite(validade)) return false;
  return validade < agora.getTime();
}
function snapshotCampanhaAtivo(usuario) {
  return !!usuario && usuario.planoMetodo === "convite" && !!usuario.planoRecursos && typeof usuario.planoRecursos === "object";
}
function recursosDoUsuario(usuario, configs) {
  const plano = String(usuario?.planoId || "gratuito").toLowerCase().trim();
  let base;
  if (ehPlanoConfiguravel(plano)) {
    base = (configs || CONFIG_PLANOS_PADRAO)[plano].recursos;
  } else {
    base = RECURSOS_LEGADOS[plano] || RECURSOS_LEGADOS.gratuito;
  }
  if (snapshotCampanhaAtivo(usuario)) {
    const recursos = mesclarRecursos(base, usuario.planoRecursos);
    recursos.atlas = true;
    return recursos;
  }
  return { ...base };
}
function recursoLiberado(usuario, recurso, configs) {
  return recursosDoUsuario(usuario, configs)[recurso] === true;
}
function limiteIaDoUsuario(usuario, configs) {
  if (!usuario) return 0;
  if (ehAdminEmail(usuario.email)) return 9999;
  if (planoExpirado(usuario)) return 0;
  const status = String(usuario.planoStatus || "trial").toLowerCase().trim();
  if (status === "cancelado" || status === "expirado") return 0;
  const recursos = recursosDoUsuario(usuario, configs);
  if (!recursos.examesIa) return 0;
  return recursos.limiteIaMes;
}

// server.ts
import path3 from "path";
import { initializeApp as initAdminApp, getApps as getAdminApps3, cert as adminCert } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { getFirestore as getAdminFirestore3 } from "firebase-admin/firestore";
import { GoogleGenAI } from "@google/genai";

// src/config/promptsIA.ts
var INSTRUCAO_SISTEMA_TRANSCRICAO_LAUDO = "Transcreva fielmente os resultados do laudo. Para cada exame retorne marcador, valor, unidade, faixa de refer\xEAncia do pr\xF3prio laudo (m\xEDnimo, m\xE1ximo e texto original) e um campo incerto=true quando n\xE3o tiver certeza da leitura. N\xE3o interprete, n\xE3o classifique, n\xE3o comente.";

// src/utils/fotosNuvem.ts
import { ref, uploadString, getDownloadURL, deleteObject } from "firebase/storage";

// src/firebase.ts
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore, doc, getDocFromServer } from "firebase/firestore";
import { getStorage } from "firebase/storage";
var app = initializeApp(firebase_applet_config_default);
var db = getFirestore(app, firebase_applet_config_default.firestoreDatabaseId);
var auth = getAuth(app);
var storage = getStorage(app);
async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.warn("Please check your Firebase configuration or internet connection.");
    }
    return false;
  }
}
testConnection();

// src/utils/fotosNuvem.ts
function usuarioEhAdmin() {
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const saved = window.localStorage.getItem("trico_auth_user_active_v1");
      if (saved) {
        const u = JSON.parse(saved);
        if (u) {
          if (u.email) {
            const emailLimpo = u.email.toLowerCase().trim();
            if (ADMIN_EMAILS.some((adm) => adm.toLowerCase().trim() === emailLimpo)) {
              return true;
            }
          }
          if (u.planoMetodo === "admin_vitalicio" || u.tipo === "admin" || u.role === "admin" || u.isAdmin === true) {
            return true;
          }
        }
      }
    } catch {
    }
  }
  const user = auth.currentUser;
  if (user && user.email) {
    const emailLimpo = user.email.toLowerCase().trim();
    const isAdminEmail = ADMIN_EMAILS.some((adm) => adm.toLowerCase().trim() === emailLimpo);
    if (isAdminEmail) {
      return true;
    }
  }
  return false;
}

// src/config/planos.ts
function montarUsuario(planoId, status, email, opcoes) {
  if (opcoes?.usuario) return opcoes.usuario;
  return { planoId, planoStatus: status, email };
}
function statusPermiteUso(usuario) {
  if (planoExpirado(usuario)) return false;
  const status = String(usuario?.planoStatus || "trial").toLowerCase().trim();
  return status === "ativo" || status === "trial";
}
function temPermissaoExamesIa(planoId, status, email, opcoes) {
  if (usuarioEhAdmin() || ehAdminEmail(email)) return true;
  const usuario = montarUsuario(planoId, status, email, opcoes);
  if (!usuario.planoId || usuario.planoId === "gratuito") return false;
  if (!statusPermiteUso(usuario)) return false;
  return recursoLiberado(usuario, "examesIa", opcoes?.configs);
}
function obterLimiteMensalIa(planoId, status, email, opcoes) {
  if (usuarioEhAdmin() || ehAdminEmail(email)) return 9999;
  const usuario = montarUsuario(planoId, status, email, opcoes);
  if (!usuario.planoId || usuario.planoId === "gratuito") return 0;
  return limiteIaDoUsuario(usuario, opcoes?.configs);
}

// src/db/sessoes.ts
import { eq, desc, or } from "drizzle-orm";

// src/db/index.ts
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

// src/db/schema.ts
var schema_exports = {};
__export(schema_exports, {
  atlasConfigTable: () => atlasConfigTable,
  casoImagens: () => casoImagens,
  consultasPaciente: () => consultasPaciente,
  modelosAnamnese: () => modelosAnamnese,
  pacientes: () => pacientes,
  respostasAnamnese: () => respostasAnamnese,
  sessoesBancada: () => sessoesBancada,
  users: () => users
});
import { pgTable, text, boolean, integer, serial } from "drizzle-orm/pg-core";
var users = pgTable("users", {
  id: serial("id").primaryKey(),
  uid: text("uid").notNull().unique(),
  // UID do Firebase Auth ou identificador clínico
  nome: text("nome").notNull(),
  email: text("email").notNull(),
  titulo: text("titulo"),
  registro: text("registro"),
  clinica: text("clinica"),
  telefone: text("telefone"),
  planoId: text("plano_id").default("pro"),
  planoStatus: text("plano_status").default("trial"),
  planoCiclo: text("plano_ciclo").default("mensal"),
  planoValidade: text("plano_validade"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at")
});
var pacientes = pgTable("pacientes", {
  id: text("id").primaryKey(),
  // ID único gerado (paciente_...)
  userId: text("user_id").notNull(),
  nome: text("nome").notNull(),
  telefone: text("telefone"),
  email: text("email"),
  dataNascimento: text("data_nascimento"),
  genero: text("genero"),
  queixaPrincipal: text("queixa_principal"),
  historicoClinico: text("historico_clinico"),
  portalAtivo: boolean("portal_ativo").default(false),
  portalConviteToken: text("portal_convite_token"),
  portalConviteExpiraEm: text("portal_convite_expira_em"),
  portalAtivadoEm: text("portal_ativado_em"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at")
});
var sessoesBancada = pgTable("sessoes_bancada", {
  id: text("id").primaryKey(),
  // ID da sessão (session_...)
  userId: text("user_id").notNull(),
  clientName: text("client_name").notNull(),
  sessionDate: text("session_date").notNull(),
  area: text("area").notNull(),
  imageUrl: text("image_url").notNull(),
  imagePath: text("image_path"),
  fieldAreaCm2: text("field_area_cm2"),
  notes: text("notes"),
  casoReferenciaId: text("caso_referencia_id"),
  pacienteId: text("paciente_id"),
  pacienteUid: text("paciente_uid"),
  liberadoPaciente: boolean("liberado_paciente").default(false),
  annotationsJson: text("annotations_json").notNull(),
  // Marcações normalizadas em JSON
  totalFios: integer("total_fios").default(0),
  totalUf: integer("total_uf").default(0),
  ostiosVazios: integer("ostios_vazios").default(0),
  focosInflamacao: integer("focos_inflamacao").default(0),
  achadosCount: integer("achados_count").default(0),
  createdAt: text("created_at"),
  updatedAt: text("updated_at")
});
var consultasPaciente = pgTable("consultas_paciente", {
  id: text("id").primaryKey(),
  // ID da consulta (cons_...)
  userId: text("user_id").notNull(),
  pacienteId: text("paciente_id").notNull(),
  pacienteNome: text("paciente_nome"),
  data: text("data").notNull(),
  area: text("area").notNull(),
  sessionId: text("session_id"),
  imagemUrl: text("imagem_url"),
  queixaEvolucao: text("queixa_evolucao"),
  condutaTratamento: text("conduta_tratamento"),
  totalFios: integer("total_fios").default(0),
  totalUf: integer("total_uf").default(0),
  ostiosVazios: integer("ostios_vazios").default(0),
  focosInflamacao: integer("focos_inflamacao").default(0),
  achadosCount: integer("achados_count").default(0),
  liberadoPaciente: boolean("liberado_paciente").default(false),
  createdAt: text("created_at")
});
var modelosAnamnese = pgTable("modelos_anamnese", {
  id: text("id").primaryKey(),
  titulo: text("titulo").notNull(),
  descricao: text("descricao"),
  perguntasJson: text("perguntas_json").notNull(),
  isPadrao: boolean("is_padrao").default(false),
  createdAt: text("created_at")
});
var respostasAnamnese = pgTable("respostas_anamnese", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  pacienteId: text("paciente_id").notNull(),
  modeloId: text("modelo_id").notNull(),
  respostasJson: text("respostas_json").notNull(),
  createdAt: text("created_at")
});
var casoImagens = pgTable("caso_imagens", {
  id: text("id").primaryKey(),
  casoId: text("caso_id").notNull(),
  nomeArquivo: text("nome_arquivo"),
  tamanhoBytes: integer("tamanho_bytes"),
  dataUrl: text("data_url").notNull(),
  storagePath: text("storage_path"),
  updatedAt: text("updated_at")
});
var atlasConfigTable = pgTable("atlas_config", {
  id: text("id").primaryKey().default("config_geral"),
  removidosJson: text("removidos_json").notNull().default("[]"),
  customizadosJson: text("customizados_json").notNull().default("[]"),
  totalCasos: integer("total_casos").default(17),
  updatedAt: text("updated_at")
});

// src/db/index.ts
var createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      connectionTimeoutMillis: 15e3
    });
    global._postgresPool.on("error", (err) => {
      console.error("Unexpected error on idle SQL pool client:", err);
    });
  }
  return global._postgresPool;
};
var pool = createPool();
var db2 = drizzle(pool, { schema: schema_exports });

// src/db/sessoes.ts
async function salvarSessaoSql(input) {
  try {
    const agora = (/* @__PURE__ */ new Date()).toISOString();
    const dados = {
      id: input.id,
      userId: input.userId,
      clientName: input.clientName,
      sessionDate: input.sessionDate,
      area: input.area,
      imageUrl: input.imageUrl,
      imagePath: input.imagePath || null,
      fieldAreaCm2: input.fieldAreaCm2 != null ? String(input.fieldAreaCm2) : null,
      notes: input.notes || "",
      casoReferenciaId: input.casoReferenciaId || null,
      pacienteId: input.pacienteId || null,
      pacienteUid: input.pacienteUid || null,
      liberadoPaciente: input.liberadoPaciente ?? false,
      annotationsJson: input.annotationsJson || "[]",
      totalFios: input.totalFios || 0,
      totalUf: input.totalUf || 0,
      ostiosVazios: input.ostiosVazios || 0,
      focosInflamacao: input.focosInflamacao || 0,
      achadosCount: input.achadosCount || 0,
      createdAt: input.createdAt || agora,
      updatedAt: agora
    };
    await db2.insert(sessoesBancada).values(dados).onConflictDoUpdate({
      target: sessoesBancada.id,
      set: {
        clientName: dados.clientName,
        sessionDate: dados.sessionDate,
        area: dados.area,
        imageUrl: dados.imageUrl,
        imagePath: dados.imagePath,
        fieldAreaCm2: dados.fieldAreaCm2,
        notes: dados.notes,
        casoReferenciaId: dados.casoReferenciaId,
        pacienteId: dados.pacienteId,
        pacienteUid: dados.pacienteUid,
        liberadoPaciente: dados.liberadoPaciente,
        annotationsJson: dados.annotationsJson,
        totalFios: dados.totalFios,
        totalUf: dados.totalUf,
        ostiosVazios: dados.ostiosVazios,
        focosInflamacao: dados.focosInflamacao,
        achadosCount: dados.achadosCount,
        updatedAt: dados.updatedAt
      }
    });
    if (input.pacienteId) {
      try {
        await db2.insert(consultasPaciente).values({
          id: `cons_${input.id}`,
          userId: input.userId,
          pacienteId: input.pacienteId,
          pacienteNome: input.clientName,
          data: input.sessionDate,
          area: input.area,
          sessionId: input.id,
          imagemUrl: input.imageUrl,
          totalFios: input.totalFios || 0,
          totalUf: input.totalUf || 0,
          ostiosVazios: input.ostiosVazios || 0,
          focosInflamacao: input.focosInflamacao || 0,
          achadosCount: input.achadosCount || 0,
          liberadoPaciente: input.liberadoPaciente ?? false,
          createdAt: input.createdAt || agora
        }).onConflictDoUpdate({
          target: consultasPaciente.id,
          set: {
            data: input.sessionDate,
            area: input.area,
            imagemUrl: input.imageUrl,
            totalFios: input.totalFios || 0,
            totalUf: input.totalUf || 0,
            ostiosVazios: input.ostiosVazios || 0,
            focosInflamacao: input.focosInflamacao || 0,
            achadosCount: input.achadosCount || 0,
            liberadoPaciente: input.liberadoPaciente ?? false
          }
        });
      } catch (consErr) {
        console.warn("Aviso ao sincronizar consulta relacional:", consErr);
      }
    }
    return dados;
  } catch (error) {
    console.error("Falha ao salvar sess\xE3o no PostgreSQL:", error);
    throw new Error("Falha ao gravar sess\xE3o no banco de dados relacional.", { cause: error });
  }
}
async function listarSessoesSql(userId) {
  try {
    if (userId && userId !== "especialista_consultorio") {
      return await db2.select().from(sessoesBancada).where(or(eq(sessoesBancada.userId, userId), eq(sessoesBancada.userId, "especialista_consultorio"))).orderBy(desc(sessoesBancada.createdAt));
    }
    return await db2.select().from(sessoesBancada).orderBy(desc(sessoesBancada.createdAt));
  } catch (error) {
    console.error("Falha ao listar sess\xF5es no PostgreSQL:", error);
    throw new Error("Falha ao buscar sess\xF5es no banco de dados.", { cause: error });
  }
}
async function obterSessaoSql(id) {
  try {
    const res = await db2.select().from(sessoesBancada).where(eq(sessoesBancada.id, id)).limit(1);
    return res[0] || null;
  } catch (error) {
    console.error(`Falha ao obter sess\xE3o ${id} no PostgreSQL:`, error);
    throw new Error(`Falha ao recuperar sess\xE3o ${id}.`, { cause: error });
  }
}
async function deletarSessaoSql(id) {
  try {
    await db2.delete(consultasPaciente).where(eq(consultasPaciente.sessionId, id));
    await db2.delete(sessoesBancada).where(eq(sessoesBancada.id, id));
    return { sucesso: true };
  } catch (error) {
    console.error(`Falha ao deletar sess\xE3o ${id} no PostgreSQL:`, error);
    throw new Error(`Falha ao excluir sess\xE3o ${id}.`, { cause: error });
  }
}

// src/db/pacientes.ts
import { eq as eq2, desc as desc2, or as or2 } from "drizzle-orm";
async function salvarPacienteSql(input) {
  try {
    const agora = (/* @__PURE__ */ new Date()).toISOString();
    const dados = {
      id: input.id,
      userId: input.userId,
      nome: input.nome,
      telefone: input.telefone || null,
      email: input.email || null,
      dataNascimento: input.dataNascimento || null,
      genero: input.genero || null,
      queixaPrincipal: input.queixaPrincipal || null,
      historicoClinico: input.historicoClinico || null,
      portalAtivo: input.portalAtivo ?? false,
      portalConviteToken: input.portalConviteToken || null,
      portalConviteExpiraEm: input.portalConviteExpiraEm || null,
      portalAtivadoEm: input.portalAtivadoEm || null,
      createdAt: input.createdAt || agora,
      updatedAt: agora
    };
    await db2.insert(pacientes).values(dados).onConflictDoUpdate({
      target: pacientes.id,
      set: {
        nome: dados.nome,
        telefone: dados.telefone,
        email: dados.email,
        dataNascimento: dados.dataNascimento,
        genero: dados.genero,
        queixaPrincipal: dados.queixaPrincipal,
        historicoClinico: dados.historicoClinico,
        portalAtivo: dados.portalAtivo,
        portalConviteToken: dados.portalConviteToken,
        portalConviteExpiraEm: dados.portalConviteExpiraEm,
        portalAtivadoEm: dados.portalAtivadoEm,
        updatedAt: dados.updatedAt
      }
    });
    return dados;
  } catch (error) {
    console.error("Falha ao salvar paciente no PostgreSQL:", error);
    throw new Error("Falha ao salvar paciente no banco de dados.", { cause: error });
  }
}
async function listarPacientesSql(userId) {
  try {
    if (userId && userId !== "especialista_consultorio") {
      return await db2.select().from(pacientes).where(or2(eq2(pacientes.userId, userId), eq2(pacientes.userId, "especialista_consultorio"))).orderBy(desc2(pacientes.createdAt));
    }
    return await db2.select().from(pacientes).orderBy(desc2(pacientes.createdAt));
  } catch (error) {
    console.error("Falha ao listar pacientes no PostgreSQL:", error);
    throw new Error("Falha ao listar pacientes do banco de dados.", { cause: error });
  }
}
async function deletarPacienteSql(id) {
  try {
    await db2.delete(pacientes).where(eq2(pacientes.id, id));
    return { sucesso: true };
  } catch (error) {
    console.error(`Falha ao excluir paciente ${id} no PostgreSQL:`, error);
    throw new Error(`Falha ao excluir paciente ${id}.`, { cause: error });
  }
}

// src/db/users.ts
import { eq as eq3 } from "drizzle-orm";
async function getOrCreateUser(uid, email, nome) {
  try {
    const agora = (/* @__PURE__ */ new Date()).toISOString();
    const result = await db2.insert(users).values({
      uid,
      email,
      nome: nome || email.split("@")[0] || "Profissional",
      createdAt: agora,
      updatedAt: agora
    }).onConflictDoUpdate({
      target: users.uid,
      set: {
        email,
        ...nome ? { nome } : {},
        updatedAt: agora
      }
    }).returning();
    return result[0];
  } catch (error) {
    console.error("Falha ao obter ou criar usu\xE1rio no Cloud SQL:", error);
    throw new Error("Falha ao sincronizar perfil de usu\xE1rio.", { cause: error });
  }
}
async function getUserByUid(uid) {
  try {
    const rows = await db2.select().from(users).where(eq3(users.uid, uid)).limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error(`Falha ao buscar usu\xE1rio ${uid} no Cloud SQL:`, error);
    throw new Error("Falha ao consultar usu\xE1rio no banco de dados.", { cause: error });
  }
}

// src/db/atlasServerStore.ts
import fs from "fs";
import path from "path";
import { getApps as getAdminApps } from "firebase-admin/app";
import { getFirestore as getAdminFirestore } from "firebase-admin/firestore";
var FIRESTORE_DATABASE_ID = process.env.FIREBASE_DATABASE_ID || firebase_applet_config_default.firestoreDatabaseId;
function dbAdminNomeado() {
  return getAdminFirestore(getAdminApps()[0], FIRESTORE_DATABASE_ID);
}
var storeEmMemoria = {
  config: {
    removidos: [],
    customizados: [],
    totalCasos: 17,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  },
  fotos: {}
};
var CAMINHO_ARQUIVO_LOCAL = path.resolve(process.cwd(), ".atlas_store.json");
var CAMINHO_ARQUIVO_TMP = path.join("/tmp", ".tricocalazans_atlas_store.json");
function salvarArquivoDisco(dados) {
  const json = JSON.stringify(dados, null, 2);
  try {
    fs.writeFileSync(CAMINHO_ARQUIVO_LOCAL, json, "utf8");
  } catch {
    try {
      fs.writeFileSync(CAMINHO_ARQUIVO_TMP, json, "utf8");
    } catch (e) {
      console.warn("\u26A0\uFE0F [Atlas Server] Erro ao gravar persist\xEAncia em disco:", e);
    }
  }
}
function carregarArquivoDisco() {
  for (const p of [CAMINHO_ARQUIVO_LOCAL, CAMINHO_ARQUIVO_TMP]) {
    try {
      if (fs.existsSync(p)) {
        const raw = fs.readFileSync(p, "utf8");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.config) {
            storeEmMemoria = {
              config: {
                removidos: Array.isArray(parsed.config.removidos) ? parsed.config.removidos : [],
                customizados: Array.isArray(parsed.config.customizados) ? parsed.config.customizados : [],
                totalCasos: typeof parsed.config.totalCasos === "number" ? parsed.config.totalCasos : 17,
                updatedAt: parsed.config.updatedAt || (/* @__PURE__ */ new Date()).toISOString()
              },
              fotos: parsed.fotos || {}
            };
            return true;
          }
        }
      }
    } catch {
    }
  }
  return false;
}
carregarArquivoDisco();
var sqlInicializado = false;
async function inicializarTabelasSql() {
  if (sqlInicializado) return;
  try {
    const pool2 = createPool();
    await pool2.query(`
      CREATE TABLE IF NOT EXISTS atlas_config (
        id TEXT PRIMARY KEY DEFAULT 'config_geral',
        removidos_json TEXT NOT NULL DEFAULT '[]',
        customizados_json TEXT NOT NULL DEFAULT '[]',
        total_casos INTEGER DEFAULT 17,
        updated_at TEXT
      );
      CREATE TABLE IF NOT EXISTS caso_imagens (
        id TEXT PRIMARY KEY,
        caso_id TEXT NOT NULL,
        nome_arquivo TEXT,
        tamanho_bytes INTEGER,
        data_url TEXT NOT NULL,
        storage_path TEXT,
        updated_at TEXT
      );
    `);
    sqlInicializado = true;
    const resConfig = await pool2.query(`SELECT * FROM atlas_config WHERE id = 'config_geral' LIMIT 1`);
    if (resConfig.rows.length > 0) {
      const row = resConfig.rows[0];
      const removidos = JSON.parse(row.removidos_json || "[]");
      const customizados = JSON.parse(row.customizados_json || "[]");
      if (removidos.length > 0 || customizados.length > 0) {
        storeEmMemoria.config.removidos = removidos;
        storeEmMemoria.config.customizados = customizados;
        storeEmMemoria.config.totalCasos = row.total_casos || 17 - removidos.length + customizados.length;
        storeEmMemoria.config.updatedAt = row.updated_at || storeEmMemoria.config.updatedAt;
      }
    }
    const resFotos = await pool2.query(`SELECT * FROM caso_imagens`);
    if (resFotos.rows.length > 0) {
      for (const row of resFotos.rows) {
        if (!storeEmMemoria.fotos[row.caso_id]) {
          storeEmMemoria.fotos[row.caso_id] = [];
        }
        const existe = storeEmMemoria.fotos[row.caso_id].some((f) => f.id === row.id);
        if (!existe) {
          storeEmMemoria.fotos[row.caso_id].push({
            id: row.id,
            casoId: row.caso_id,
            dataUrl: row.data_url,
            nomeArquivo: row.nome_arquivo || void 0,
            tamanhoBytes: row.tamanho_bytes || void 0,
            storagePath: row.storage_path || void 0,
            dataAtualizacao: Date.now()
          });
        }
      }
    }
  } catch (err) {
    console.debug("Aviso SQL Atlas Server:", err?.message || err);
  }
}
inicializarTabelasSql().catch(() => {
});
async function sincronizarComFirestoreAdmin(tipo, payload) {
  try {
    if (!getAdminApps().length) return;
    const adminDb = dbAdminNomeado();
    if (tipo === "config") {
      await adminDb.collection("caso_imagens").doc("--atlas-casos-config--").set({
        casoId: "--atlas-casos-config--",
        dataUrl: "config-atlas",
        casoJson: JSON.stringify(payload),
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      }, { merge: true });
      await adminDb.collection("atlas_casos").doc("--config-geral--").set({
        id: "--config-geral--",
        removidos: payload.removidos,
        customizados: payload.customizados,
        totalCasos: payload.totalCasos,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      }, { merge: true });
    } else if (tipo === "foto" && payload.casoId) {
      const oficial = payload.casoId;
      const fotos = payload.fotos;
      const urlPrincipal = fotos[0]?.dataUrl || "";
      await adminDb.collection("caso_imagens").doc(oficial).set({
        casoId: oficial,
        nomeArquivo: fotos[0]?.nomeArquivo || `${oficial}.jpg`,
        tamanhoBytes: fotos[0]?.tamanhoBytes || urlPrincipal.length,
        dataUrl: urlPrincipal,
        storagePath: fotos[0]?.storagePath || "",
        imagensJson: JSON.stringify(fotos),
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      }, { merge: true });
    }
  } catch (e) {
    console.debug("Aviso Firestore Admin sync:", e?.message || e);
  }
}
function obterConfigAtlasServer() {
  return storeEmMemoria.config;
}
async function salvarConfigAtlasServer(removidos, customizados) {
  const agora = (/* @__PURE__ */ new Date()).toISOString();
  if (Array.isArray(removidos)) {
    const setRemovidos = /* @__PURE__ */ new Set([...storeEmMemoria.config.removidos, ...removidos]);
    storeEmMemoria.config.removidos = Array.from(setRemovidos);
  }
  if (Array.isArray(customizados)) {
    const map = /* @__PURE__ */ new Map();
    for (const c of storeEmMemoria.config.customizados) {
      if (c && c.id) map.set(c.id, c);
    }
    for (const c of customizados) {
      if (c && c.id) map.set(c.id, c);
    }
    storeEmMemoria.config.customizados = Array.from(map.values());
  }
  const total = Math.max(0, 17 - storeEmMemoria.config.removidos.length + storeEmMemoria.config.customizados.length);
  storeEmMemoria.config.totalCasos = total;
  storeEmMemoria.config.updatedAt = agora;
  salvarArquivoDisco(storeEmMemoria);
  try {
    const pool2 = createPool();
    await pool2.query(
      `INSERT INTO atlas_config (id, removidos_json, customizados_json, total_casos, updated_at)
       VALUES ('config_geral', $1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET
         removidos_json = EXCLUDED.removidos_json,
         customizados_json = EXCLUDED.customizados_json,
         total_casos = EXCLUDED.total_casos,
         updated_at = EXCLUDED.updated_at`,
      [
        JSON.stringify(storeEmMemoria.config.removidos),
        JSON.stringify(storeEmMemoria.config.customizados),
        storeEmMemoria.config.totalCasos,
        agora
      ]
    );
  } catch {
  }
  sincronizarComFirestoreAdmin("config", storeEmMemoria.config).catch(() => {
  });
  return storeEmMemoria.config;
}
function obterFotosAtlasServer(casoId) {
  if (casoId) {
    return storeEmMemoria.fotos[casoId] || [];
  }
  return storeEmMemoria.fotos;
}
async function salvarFotosCasoServer(casoId, fotos) {
  if (!casoId || !Array.isArray(fotos)) return [];
  storeEmMemoria.fotos[casoId] = fotos;
  salvarArquivoDisco(storeEmMemoria);
  try {
    const pool2 = createPool();
    for (const f of fotos) {
      await pool2.query(
        `INSERT INTO caso_imagens (id, caso_id, nome_arquivo, tamanho_bytes, data_url, storage_path, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO UPDATE SET
           data_url = EXCLUDED.data_url,
           storage_path = EXCLUDED.storage_path,
           nome_arquivo = EXCLUDED.nome_arquivo,
           tamanho_bytes = EXCLUDED.tamanho_bytes,
           updated_at = EXCLUDED.updated_at`,
        [
          f.id || `${casoId}_img_${Date.now()}`,
          casoId,
          f.nomeArquivo || `${casoId}.jpg`,
          f.tamanhoBytes || (f.dataUrl ? f.dataUrl.length : 0),
          f.dataUrl || "",
          f.storagePath || "",
          (/* @__PURE__ */ new Date()).toISOString()
        ]
      );
    }
  } catch {
  }
  sincronizarComFirestoreAdmin("foto", { casoId, fotos }).catch(() => {
  });
  return fotos;
}
async function salvarLoteFotosServer(lote) {
  let alterados = 0;
  for (const [casoId, fotos] of Object.entries(lote)) {
    if (casoId && Array.isArray(fotos) && fotos.length > 0) {
      storeEmMemoria.fotos[casoId] = fotos;
      alterados++;
    }
  }
  if (alterados > 0) {
    salvarArquivoDisco(storeEmMemoria);
    for (const [casoId, fotos] of Object.entries(lote)) {
      sincronizarComFirestoreAdmin("foto", { casoId, fotos }).catch(() => {
      });
    }
  }
  return alterados;
}
async function removerFotosCasoServer(casoId) {
  if (!casoId) return;
  delete storeEmMemoria.fotos[casoId];
  salvarArquivoDisco(storeEmMemoria);
  try {
    const pool2 = createPool();
    await pool2.query(`DELETE FROM caso_imagens WHERE caso_id = $1`, [casoId]);
  } catch {
  }
  try {
    if (getAdminApps().length) {
      const adminDb = dbAdminNomeado();
      await adminDb.collection("caso_imagens").doc(casoId).delete();
    }
  } catch {
  }
}

// src/db/indicacoesStore.ts
import fs2 from "fs";
import path2 from "path";
import { getApps as getAdminApps2 } from "firebase-admin/app";
import { getFirestore as getAdminFirestore2 } from "firebase-admin/firestore";

// src/utils/comissoesIndicacoes.ts
function tipoBeneficioDaRegra(regra) {
  const tipo = regra?.tipoBeneficio;
  return tipo === "dinheiro" || tipo === "ambos" ? tipo : "dias";
}
function ganhaDias(tipo) {
  return tipo === "dias" || tipo === "ambos";
}
function ganhaDinheiro(tipo) {
  return tipo === "dinheiro" || tipo === "ambos";
}
function porcentagemComissaoValida(valor) {
  const numero = typeof valor === "number" ? valor : Number(valor);
  if (!Number.isFinite(numero) || numero <= 0 || numero > 100) return void 0;
  return numero;
}
function planoGeraComissao(planoId) {
  return planoId === "mensal" || planoId === "anual";
}
function calcularComissaoCentavos(params) {
  const tipo = params.tipoBeneficio ?? "dias";
  if (!ganhaDinheiro(tipo)) return 0;
  if (!planoGeraComissao(params.planoId)) return 0;
  const porcentagem = porcentagemComissaoValida(params.porcentagemComissao);
  if (porcentagem === void 0) return 0;
  const valor = Number(params.valorCentavos);
  if (!Number.isFinite(valor) || valor <= 0) return 0;
  return Math.round(valor * porcentagem / 100);
}

// src/db/indicacoesStore.ts
var FIRESTORE_DATABASE_ID2 = process.env.FIREBASE_DATABASE_ID || firebase_applet_config_default.firestoreDatabaseId;
function dbAdminNomeado2() {
  return getAdminFirestore2(getAdminApps2()[0], FIRESTORE_DATABASE_ID2);
}
var FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || firebase_applet_config_default.projectId;
var FIREBASE_API_KEY = process.env.FIREBASE_API_KEY || firebase_applet_config_default.apiKey;
function urlDocumentoRest(caminho) {
  return `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID2}/documents/${caminho}?key=${FIREBASE_API_KEY}`;
}
function deValorRest(valor) {
  if (!valor || typeof valor !== "object") return void 0;
  if ("stringValue" in valor) return valor.stringValue;
  if ("integerValue" in valor) return Number(valor.integerValue);
  if ("doubleValue" in valor) return Number(valor.doubleValue);
  if ("booleanValue" in valor) return valor.booleanValue;
  if ("nullValue" in valor) return null;
  if ("timestampValue" in valor) return valor.timestampValue;
  if ("arrayValue" in valor) return (valor.arrayValue.values || []).map(deValorRest);
  if ("mapValue" in valor) return deCamposRest(valor.mapValue.fields || {});
  return void 0;
}
function deCamposRest(fields) {
  const saida = {};
  for (const [chave, valor] of Object.entries(fields || {})) saida[chave] = deValorRest(valor);
  return saida;
}
function paraValorRest(valor) {
  if (valor === null || valor === void 0) return { nullValue: null };
  if (typeof valor === "string") return { stringValue: valor };
  if (typeof valor === "boolean") return { booleanValue: valor };
  if (typeof valor === "number") {
    return Number.isInteger(valor) ? { integerValue: String(valor) } : { doubleValue: valor };
  }
  if (Array.isArray(valor)) return { arrayValue: { values: valor.map(paraValorRest) } };
  if (typeof valor === "object") {
    const fields = {};
    for (const [chave, v] of Object.entries(valor)) {
      if (v !== void 0) fields[chave] = paraValorRest(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(valor) };
}
async function lerDocumentoRest(caminho) {
  const resposta = await fetch(urlDocumentoRest(caminho));
  if (resposta.status === 404) return null;
  if (!resposta.ok) {
    throw new Error(`Firestore REST GET ${caminho} respondeu ${resposta.status}`);
  }
  const corpo = await resposta.json();
  return deCamposRest(corpo.fields || {});
}
async function gravarDocumentoRest(caminho, dados, somenteSeNaoExistir = false) {
  const campos = Object.keys(dados).filter((c) => dados[c] !== void 0);
  const params = new URLSearchParams({ key: FIREBASE_API_KEY });
  for (const campo of campos) params.append("updateMask.fieldPaths", campo);
  if (somenteSeNaoExistir) params.set("currentDocument.exists", "false");
  const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID2}/documents/${caminho}?${params.toString()}`;
  const fields = {};
  for (const campo of campos) fields[campo] = paraValorRest(dados[campo]);
  const resposta = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields })
  });
  if (!resposta.ok) {
    const texto = (await resposta.text().catch(() => "")).slice(0, 300);
    throw new Error(`Firestore REST PATCH ${caminho} respondeu ${resposta.status}: ${texto}`);
  }
}
var CONFIG_PADRAO = {
  porcentagemPadrao: 10,
  cupomPadrao: "TRICO10",
  diasBonusPadrao: 30,
  linkDescontoMensal: "https://pay.kiwify.com.br/JafJtAb",
  linkDescontoAnual: "https://pay.kiwify.com.br/hXCpAZt",
  influenciadores: [],
  atualizadoEm: (/* @__PURE__ */ new Date()).toISOString()
};
var storeEmMemoria2 = {
  config: { ...CONFIG_PADRAO },
  historico: []
};
var CAMINHO_ARQUIVO_LOCAL2 = path2.resolve(process.cwd(), ".indicacoes_store.json");
var CAMINHO_ARQUIVO_TMP2 = path2.join("/tmp", ".tricocalazans_indicacoes_store.json");
function salvarArquivoDisco2(dados) {
  const json = JSON.stringify(dados, null, 2);
  try {
    fs2.writeFileSync(CAMINHO_ARQUIVO_LOCAL2, json, "utf8");
  } catch (err) {
    try {
      fs2.writeFileSync(CAMINHO_ARQUIVO_TMP2, json, "utf8");
    } catch {
    }
  }
}
function carregarArquivoDisco2() {
  try {
    if (fs2.existsSync(CAMINHO_ARQUIVO_LOCAL2)) {
      const conteudo = fs2.readFileSync(CAMINHO_ARQUIVO_LOCAL2, "utf8");
      if (conteudo && conteudo.trim().length > 0) {
        return JSON.parse(conteudo);
      }
    }
  } catch {
  }
  try {
    if (fs2.existsSync(CAMINHO_ARQUIVO_TMP2)) {
      const conteudo = fs2.readFileSync(CAMINHO_ARQUIVO_TMP2, "utf8");
      if (conteudo && conteudo.trim().length > 0) {
        return JSON.parse(conteudo);
      }
    }
  } catch {
  }
  return null;
}
var dadosIniciais = carregarArquivoDisco2();
if (dadosIniciais && dadosIniciais.config) {
  storeEmMemoria2 = {
    config: {
      ...CONFIG_PADRAO,
      ...dadosIniciais.config
    },
    historico: Array.isArray(dadosIniciais.historico) ? dadosIniciais.historico : []
  };
}
async function obterConfigIndicacoesServer() {
  try {
    const dados = await lerDocumentoRest("configuracoes_sistema/indicacoes");
    if (dados) {
      storeEmMemoria2.config = {
        ...CONFIG_PADRAO,
        ...dados,
        influenciadores: Array.isArray(dados.influenciadores) ? dados.influenciadores : []
      };
      return storeEmMemoria2.config;
    }
  } catch (e) {
    console.warn("N\xE3o foi poss\xEDvel ler config de indica\xE7\xF5es via REST:", e);
  }
  try {
    if (getAdminApps2().length > 0) {
      const db3 = dbAdminNomeado2();
      const doc2 = await db3.collection("configuracoes_sistema").doc("indicacoes").get();
      if (doc2.exists) {
        const dados = doc2.data();
        storeEmMemoria2.config = {
          ...storeEmMemoria2.config,
          ...dados
        };
      }
    }
  } catch (e) {
    console.warn("N\xE3o foi poss\xEDvel sincronizar config de indica\xE7\xF5es com o Firestore:", e);
  }
  return storeEmMemoria2.config;
}
async function salvarConfigIndicacoesServer(novaConfig) {
  storeEmMemoria2.config = {
    ...storeEmMemoria2.config,
    ...novaConfig,
    atualizadoEm: (/* @__PURE__ */ new Date()).toISOString()
  };
  salvarArquivoDisco2(storeEmMemoria2);
  try {
    if (getAdminApps2().length > 0) {
      const db3 = dbAdminNomeado2();
      await db3.collection("configuracoes_sistema").doc("indicacoes").set(storeEmMemoria2.config, { merge: true });
    }
  } catch (e) {
    console.error("Erro ao persistir config de indica\xE7\xF5es no Firestore:", e);
  }
  return storeEmMemoria2.config;
}
function obterRegraParaUsuarioServer(email) {
  const config = storeEmMemoria2.config;
  const limpo = (email || "").toLowerCase().trim();
  const linkMensalPadrao = config.linkDescontoMensal || "https://pay.kiwify.com.br/JafJtAb";
  const linkAnualPadrao = config.linkDescontoAnual || "https://pay.kiwify.com.br/hXCpAZt";
  if (limpo && Array.isArray(config.influenciadores)) {
    const influenciador = config.influenciadores.find(
      (inf) => inf.ativo && inf.email.toLowerCase().trim() === limpo
    );
    if (influenciador) {
      return {
        ehInfluenciador: true,
        porcentagemDesconto: influenciador.porcentagemDesconto || config.porcentagemPadrao,
        codigoCupom: influenciador.codigoCupom || config.cupomPadrao,
        diasBonusIndicador: influenciador.diasBonusIndicador || config.diasBonusPadrao,
        tipoBeneficio: tipoBeneficioDaRegra(influenciador),
        porcentagemComissao: porcentagemComissaoValida(influenciador.porcentagemComissao),
        linkDescontoMensal: influenciador.linkDescontoMensal || linkMensalPadrao,
        linkDescontoAnual: influenciador.linkDescontoAnual || linkAnualPadrao,
        nomeInfluenciador: influenciador.nome
      };
    }
  }
  return {
    ehInfluenciador: false,
    porcentagemDesconto: config.porcentagemPadrao || 10,
    codigoCupom: config.cupomPadrao || "TRICO10",
    diasBonusIndicador: config.diasBonusPadrao || 30,
    // Usuário comum (sem regra de parceira): só dias, nunca comissão.
    tipoBeneficio: "dias",
    porcentagemComissao: void 0,
    linkDescontoMensal: linkMensalPadrao,
    linkDescontoAnual: linkAnualPadrao
  };
}
async function registrarConversaoIndicacaoServer(item) {
  const tipoBeneficio = item.tipoBeneficio ?? "dias";
  const porcentagemComissao = porcentagemComissaoValida(item.porcentagemComissao);
  const comissaoCentavos = calcularComissaoCentavos({
    planoId: item.planoId,
    valorCentavos: item.valorCentavos,
    tipoBeneficio,
    porcentagemComissao
  });
  const orderId = (item.kiwifyOrderId || "").trim();
  const novoItem = {
    ...item,
    id: orderId || `ind_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    data: (/* @__PURE__ */ new Date()).toISOString(),
    status: "aprovado",
    tipoBeneficio,
    porcentagemComissao,
    comissaoCentavos,
    comissaoStatus: comissaoCentavos > 0 ? "pendente" : "sem_comissao",
    diasConcedidos: ganhaDias(tipoBeneficio) ? item.diasConcedidos : 0
  };
  if (orderId) {
    const existente = await lerDocumentoRest(`historico_indicacoes/${encodeURIComponent(orderId)}`).catch(() => null);
    if (existente) {
      return { item: { id: orderId, ...existente }, criado: false };
    }
  }
  await gravarDocumentoRest(
    `historico_indicacoes/${encodeURIComponent(novoItem.id)}`,
    { ...novoItem },
    Boolean(orderId)
  );
  storeEmMemoria2.historico = [
    novoItem,
    ...storeEmMemoria2.historico.filter((h) => h.id !== novoItem.id)
  ];
  salvarArquivoDisco2(storeEmMemoria2);
  return { item: novoItem, criado: true };
}
async function buscarHistoricoIndicacaoServer(orderId) {
  const limpo = (orderId || "").trim();
  if (!limpo) return null;
  const dados = await lerDocumentoRest(`historico_indicacoes/${encodeURIComponent(limpo)}`).catch(() => null);
  return dados ? { id: limpo, ...dados } : null;
}
async function marcarReembolsoIndicacaoServer(orderId) {
  const limpo = (orderId || "").trim();
  if (!limpo) return false;
  const existente = await lerDocumentoRest(`historico_indicacoes/${encodeURIComponent(limpo)}`).catch(() => null);
  if (!existente) return false;
  if (existente.status === "reembolsado") return true;
  const agora = (/* @__PURE__ */ new Date()).toISOString();
  await gravarDocumentoRest(`historico_indicacoes/${encodeURIComponent(limpo)}`, {
    status: "reembolsado",
    comissaoCentavos: 0,
    comissaoStatus: "sem_comissao",
    comissaoPagaEm: null,
    updatedAt: agora
  });
  const emMemoria = storeEmMemoria2.historico.find((h) => h.id === limpo);
  if (emMemoria) {
    emMemoria.status = "reembolsado";
    emMemoria.comissaoCentavos = 0;
    emMemoria.comissaoStatus = "sem_comissao";
    emMemoria.updatedAt = agora;
    salvarArquivoDisco2(storeEmMemoria2);
  }
  return true;
}
async function listarHistoricoIndicacoesServer(filtroEmail) {
  try {
    if (getAdminApps2().length > 0) {
      const db3 = dbAdminNomeado2();
      let query = db3.collection("historico_indicacoes").orderBy("data", "desc").limit(100);
      if (filtroEmail) {
        query = db3.collection("historico_indicacoes").where("indicadorEmail", "==", filtroEmail.toLowerCase().trim()).orderBy("data", "desc").limit(100);
      }
      const snapshot = await query.get();
      if (!snapshot.empty) {
        const itens = [];
        snapshot.forEach((doc2) => itens.push(doc2.data()));
        if (itens.length > 0) {
          if (!filtroEmail) {
            storeEmMemoria2.historico = itens;
          }
          return itens;
        }
      }
    }
  } catch (e) {
    console.warn("Aviso: busca no Firestore para hist\xF3rico de indica\xE7\xF5es utilizou cache local:", e);
  }
  if (filtroEmail) {
    const limpo = filtroEmail.toLowerCase().trim();
    return storeEmMemoria2.historico.filter((h) => h.indicadorEmail.toLowerCase().trim() === limpo);
  }
  return storeEmMemoria2.historico;
}

// server.ts
dotenv.config();
var stripeSecretKey = process.env.STRIPE_SECRET_KEY || "";
var stripePublishableKey = process.env.VITE_STRIPE_PUBLISHABLE_KEY || "";
var stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET || "";
function criarInstanciaStripe(chave) {
  if (!chave || chave.trim() === "" || chave.includes("sua_chave_secreta")) return null;
  try {
    return new Stripe(chave.trim(), {
      apiVersion: "2025-01-27.acacia"
    });
  } catch (e) {
    console.warn("\u26A0\uFE0F Erro ao instanciar Stripe com chave fornecida:", e);
    return null;
  }
}
var stripe = criarInstanciaStripe(stripeSecretKey);
function salvarVariaveisNoEnv(vars) {
  const envPath = path3.resolve(process.cwd(), ".env");
  let conteudoAtual = "";
  try {
    if (fs3.existsSync(envPath)) {
      conteudoAtual = fs3.readFileSync(envPath, "utf8");
    }
  } catch (err) {
    console.warn("N\xE3o foi poss\xEDvel ler .env existente, criando novo:", err);
  }
  const linhas = conteudoAtual ? conteudoAtual.split("\n") : [];
  const chavesPendentes = new Set(Object.keys(vars));
  const novasLinhas = linhas.map((linha) => {
    const match = linha.match(/^\s*([A-Za-z_0-9]+)\s*=/);
    if (match && chavesPendentes.has(match[1])) {
      const chave = match[1];
      chavesPendentes.delete(chave);
      return `${chave}="${vars[chave]}"`;
    }
    return linha;
  });
  chavesPendentes.forEach((chave) => {
    novasLinhas.push(`${chave}="${vars[chave]}"`);
  });
  try {
    fs3.writeFileSync(envPath, novasLinhas.join("\n").trim() + "\n", "utf8");
  } catch (err) {
    console.error("Erro ao escrever arquivo .env:", err);
  }
}
var app2 = express();
var PORT = Number(process.env.PORT) || 3e3;
var firebaseAdminInitialized = false;
var firebaseAdminComCredencial = false;
try {
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    const creds = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    initAdminApp({
      credential: adminCert(creds)
    });
    firebaseAdminInitialized = true;
    firebaseAdminComCredencial = true;
  } else if (!getAdminApps3().length) {
    initAdminApp();
    firebaseAdminInitialized = true;
  } else {
    firebaseAdminInitialized = true;
  }
} catch (e) {
  console.warn("\u26A0\uFE0F Aviso ao inicializar Firebase Admin no servidor (modo fallback ativo):", e);
}
var FIRESTORE_DATABASE_ID3 = process.env.FIREBASE_DATABASE_ID || firebase_applet_config_default.firestoreDatabaseId;
function dbAdminNomeado3() {
  return getAdminFirestore3(getAdminApps3()[0], FIRESTORE_DATABASE_ID3);
}
var FIREBASE_PROJECT_ID2 = process.env.FIREBASE_PROJECT_ID || firebase_applet_config_default.projectId;
var FIREBASE_API_KEY2 = process.env.FIREBASE_API_KEY || firebase_applet_config_default.apiKey;
function valorFirestoreRest(valor) {
  if (valor === null) return { nullValue: null };
  if (typeof valor === "string") return { stringValue: valor };
  if (typeof valor === "boolean") return { booleanValue: valor };
  if (Number.isInteger(valor)) return { integerValue: String(valor) };
  return { doubleValue: valor };
}
function montarRequisicaoAssinaturaPendente(email, dados) {
  const campos = Object.keys(dados);
  const params = new URLSearchParams({ key: FIREBASE_API_KEY2 });
  for (const campo of campos) params.append("updateMask.fieldPaths", campo);
  const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID2}/databases/${FIRESTORE_DATABASE_ID3}/documents/assinaturas_pendentes/${encodeURIComponent(email)}?${params.toString()}`;
  const fields = {};
  for (const campo of campos) fields[campo] = valorFirestoreRest(dados[campo]);
  return { url, corpo: { fields } };
}
async function gravarAssinaturaPendenteRest(email, dados) {
  const { url, corpo } = montarRequisicaoAssinaturaPendente(email, dados);
  const resposta = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corpo)
  });
  if (!resposta.ok) {
    const texto = (await resposta.text().catch(() => "")).slice(0, 300);
    throw new Error(`Firestore REST respondeu ${resposta.status}: ${texto}`);
  }
}
function tokenKiwifyValido(req) {
  const esperado = process.env.KIWIFY_WEBHOOK_TOKEN || "";
  if (!esperado) {
    console.warn("\u26A0\uFE0F KIWIFY_WEBHOOK_TOKEN n\xE3o definido: webhook Kiwify aceito sem token.");
    return true;
  }
  const recebido = String(req.query.token || req.headers["x-webhook-token"] || "");
  const bufEsperado = Buffer.from(esperado);
  const bufRecebido = Buffer.from(recebido);
  return bufEsperado.length === bufRecebido.length && timingSafeEqual(bufEsperado, bufRecebido);
}
app2.post("/api/stripe/webhook", express.raw({ type: "application/json" }), async (req, res) => {
  const webhookSecret = stripeWebhookSecret || process.env.STRIPE_WEBHOOK_SECRET;
  if (stripe && webhookSecret) {
    const sig = req.headers["stripe-signature"];
    try {
      const event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
      if (event.type === "checkout.session.completed") {
        const session = event.data.object;
        const uid = session.metadata?.usuarioUid || session.client_reference_id;
        const planoId = session.metadata?.planoId || "anual";
        const ciclo = session.metadata?.ciclo || "anual";
        console.log("\u2705 Pagamento confirmado via Stripe Checkout:", session.id, { uid, planoId, ciclo });
        if (uid && firebaseAdminInitialized) {
          try {
            const dbAdmin = dbAdminNomeado3();
            await dbAdmin.collection("usuarios_profissionais").doc(uid).set({
              planoId,
              planoStatus: "ativo",
              planoCiclo: ciclo,
              planoMetodo: session.payment_method_types?.[0] || "stripe",
              planoValidade: ciclo === "anual" ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1e3).toISOString() : new Date(Date.now() + 30 * 24 * 60 * 60 * 1e3).toISOString(),
              stripeCustomerId: typeof session.customer === "string" ? session.customer : void 0,
              stripeSubscriptionId: typeof session.subscription === "string" ? session.subscription : session.id,
              updatedAt: (/* @__PURE__ */ new Date()).toISOString()
            }, { merge: true });
            console.log(`\u2705 Assinatura atualizada no Firestore para usu\xE1rio ${uid}`);
          } catch (fsErr) {
            console.error("Erro ao atualizar usu\xE1rio no Firestore via webhook:", fsErr);
          }
        }
      }
      return res.json({ received: true });
    } catch (err) {
      console.warn("\u26A0\uFE0F Erro ao verificar assinatura do Webhook Stripe:", err.message);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }
  }
  return res.json({ received: true, aviso: "Modo dev/simulado sem valida\xE7\xE3o estrita" });
});
app2.use(express.json({ limit: "25mb" }));
app2.use(express.urlencoded({ extended: true, limit: "25mb" }));
app2.get("/api/kiwify/webhook", (_req, res) => {
  return res.status(200).json({
    status: "online",
    servico: "Webhook Kiwify TricoCalazans",
    planosConfigurados: {
      degustacao: "https://pay.kiwify.com.br/ltmVSfe (R$ 5,00 / 7 dias)",
      mensal: "https://pay.kiwify.com.br/UzqmVk6 (R$ 69,90 / m\xEAs)",
      anual: "https://pay.kiwify.com.br/hXCpAZt (12x R$ 49,90 / ano)"
    }
  });
});
app2.post("/api/kiwify/webhook", async (req, res) => {
  try {
    if (!tokenKiwifyValido(req)) {
      console.warn("\u26A0\uFE0F Webhook Kiwify recusado: token inv\xE1lido.");
      return res.status(401).json({ received: false, erro: "Token do webhook inv\xE1lido" });
    }
    const payload = req.body || {};
    const payloadStr = JSON.stringify(payload).toLowerCase();
    const email = (payload.Customer?.email || payload.customer?.email || payload.email || payload.Commissions?.customer_email || payload.commissions?.customer_email || "").toString().trim().toLowerCase();
    const nome = (payload.Customer?.full_name || payload.Customer?.first_name || payload.customer?.full_name || payload.customer?.name || payload.name || "").toString().trim();
    const orderStatus = (payload.order_status || payload.status || "").toString().toLowerCase();
    const eventType = (payload.webhook_event_type || payload.event || "").toString().toLowerCase();
    const orderId = payload.order_id || payload.order_ref || payload.id || `kiwify_${Date.now()}`;
    const valorCentavos = Number(
      payload.Commissions?.charge_amount || payload.commissions?.charge_amount || payload.order_amount || 0
    );
    const trackingSrc = (payload.Tracking?.src || payload.tracking?.src || payload.src || payload.sck || payload.utm_source || payload.Tracking?.utm_source || payload.subscription?.tracking?.src || payload.Subscription?.tracking?.src || "").toString().trim().toLowerCase();
    console.log(`\u{1F4E6} Webhook Kiwify recebido: [${eventType || orderStatus}] para ${email || "sem email"} (Order: ${orderId}, Ref/SRC: ${trackingSrc || "nenhum"})`);
    const isAprovado = orderStatus === "paid" || orderStatus === "approved" || eventType === "order_approved" || eventType === "subscription_renewed" || eventType === "approved";
    const isReembolso = orderStatus === "refunded" || orderStatus === "chargedback" || eventType === "order_refunded" || eventType === "order_chargeback";
    const isCancelado = isReembolso || orderStatus === "canceled" || orderStatus === "cancelled" || eventType === "subscription_canceled" || eventType === "subscription_cancelled";
    const isRenovacao = eventType === "subscription_renewed";
    if (!isAprovado && !isCancelado) {
      console.log(`\u2139\uFE0F Webhook Kiwify ignorado (status n\xE3o aprovado nem cancelado): ${eventType || orderStatus || "sem status"}`);
      return res.status(200).json({ received: true, ignorado: eventType || orderStatus || "sem_status" });
    }
    if (!email) {
      console.warn("\u26A0\uFE0F Webhook Kiwify recebido sem e-mail do cliente.");
      return res.status(200).json({ received: true, aviso: "E-mail do cliente n\xE3o identificado" });
    }
    let planoId = "mensal";
    let ciclo = "mensal";
    let diasValidade = 30;
    if (payloadStr.includes("ltmvsfe") || payloadStr.includes("degustacao") || payloadStr.includes("degusta\xE7\xE3o") || valorCentavos > 0 && valorCentavos <= 1e3) {
      planoId = "degustacao";
      ciclo = "mensal";
      diasValidade = 7;
    } else if (payloadStr.includes("hxcpazt") || payloadStr.includes("srqbf4k") || payloadStr.includes("xjvh2ab") || payloadStr.includes("anual") || valorCentavos > 2e4) {
      planoId = "anual";
      ciclo = "anual";
      diasValidade = 365;
    } else {
      planoId = "mensal";
      ciclo = "mensal";
      diasValidade = 30;
    }
    const novoStatus = isAprovado ? "ativo" : "cancelado";
    const agoraIso = (/* @__PURE__ */ new Date()).toISOString();
    const validadeData = new Date(Date.now() + diasValidade * 24 * 60 * 60 * 1e3).toISOString();
    const dadosAtualizacao = {
      planoId,
      planoStatus: novoStatus,
      planoCiclo: ciclo,
      planoMetodo: "kiwify",
      planoValidade: validadeData,
      kiwifyOrderId: String(orderId),
      updatedAt: agoraIso
    };
    let via = "assinatura_pendente";
    let gravouDireto = false;
    if (firebaseAdminComCredencial) {
      try {
        const dbAdmin = dbAdminNomeado3();
        const snapshot = await dbAdmin.collection("usuarios_profissionais").where("email", "==", email).get();
        if (!snapshot.empty) {
          for (const docSnapshot of snapshot.docs) {
            await docSnapshot.ref.set(dadosAtualizacao, { merge: true });
            console.log(`\u2705 Assinatura atualizada no Firestore para usu\xE1rio ${docSnapshot.id} (${email}) -> ${planoId} (${novoStatus})`);
          }
          gravouDireto = true;
          via = "admin";
        }
      } catch (adminErr) {
        console.error("Erro no caminho admin do webhook Kiwify, usando pendente via REST:", adminErr);
      }
    }
    if (isReembolso) {
      try {
        const zerou = await marcarReembolsoIndicacaoServer(String(orderId));
        if (zerou) console.log(`\u21A9\uFE0F Reembolso: comiss\xE3o do pedido ${orderId} zerada no hist\xF3rico.`);
      } catch (indErr) {
        console.error("Erro ao zerar comiss\xE3o do reembolso:", indErr);
      }
    } else if (isAprovado && !isRenovacao && trackingSrc && trackingSrc !== email) {
      try {
        const jaRegistrado = await buscarHistoricoIndicacaoServer(String(orderId));
        if (jaRegistrado) {
          console.log(`\u2139\uFE0F Indica\xE7\xE3o do pedido ${orderId} j\xE1 registrada; webhook repetido ignorado.`);
        } else {
          await obterConfigIndicacoesServer();
          const regraIndicador = obterRegraParaUsuarioServer(trackingSrc);
          const diasPrevistos = regraIndicador.tipoBeneficio === "dinheiro" ? 0 : regraIndicador.diasBonusIndicador || 30;
          let diasCreditados = 0;
          let indicadorNome = regraIndicador.nomeInfluenciador || "";
          if (diasPrevistos > 0 && firebaseAdminComCredencial) {
            const dbAdmin = dbAdminNomeado3();
            let indicadorSnapshot = await dbAdmin.collection("usuarios_profissionais").where("email", "==", trackingSrc).get();
            if (indicadorSnapshot.empty) {
              const docPorId = await dbAdmin.collection("usuarios_profissionais").doc(trackingSrc).get();
              if (docPorId.exists) {
                indicadorSnapshot = { empty: false, docs: [docPorId] };
              }
            }
            if (!indicadorSnapshot.empty) {
              const indDoc = indicadorSnapshot.docs[0];
              const dadosInd = indDoc.data() || {};
              const validadeAtual = dadosInd.planoValidade ? new Date(dadosInd.planoValidade).getTime() : 0;
              const baseTempo = validadeAtual > Date.now() ? validadeAtual : Date.now();
              const novaValidadeIndicador = new Date(baseTempo + diasPrevistos * 24 * 60 * 60 * 1e3).toISOString();
              await indDoc.ref.set({
                planoValidade: novaValidadeIndicador,
                planoStatus: "ativo",
                totalIndicacoesGanhas: (dadosInd.totalIndicacoesGanhas || 0) + 1,
                diasBonusAcumulados: (dadosInd.diasBonusAcumulados || 0) + diasPrevistos,
                updatedAt: (/* @__PURE__ */ new Date()).toISOString()
              }, { merge: true });
              diasCreditados = diasPrevistos;
              indicadorNome = dadosInd.nomeCompleto || dadosInd.nome || indicadorNome;
              console.log(`\u{1F381} Indica\xE7\xE3o Premiada! ${dadosInd.email || trackingSrc} recebeu +${diasPrevistos} dias de b\xF4nus (nova validade: ${novaValidadeIndicador})`);
            } else {
              console.log(`\u2139\uFE0F Indicador ${trackingSrc} n\xE3o encontrado para cr\xE9dito de dias; venda registrada mesmo assim.`);
            }
          } else if (diasPrevistos > 0) {
            console.log(`\u2139\uFE0F Dias b\xF4nus de ${trackingSrc} n\xE3o creditados: sem credencial do servidor. Comiss\xE3o/hist\xF3rico registrados.`);
          }
          const { item, criado } = await registrarConversaoIndicacaoServer({
            indicadorEmail: trackingSrc,
            indicadorNome,
            indicadoEmail: email,
            indicadoNome: nome,
            planoId,
            valorCentavos,
            diasConcedidos: diasCreditados,
            cupomUtilizado: regraIndicador.codigoCupom,
            kiwifyOrderId: String(orderId),
            tipoBeneficio: regraIndicador.tipoBeneficio,
            porcentagemComissao: regraIndicador.porcentagemComissao
          });
          if (criado) {
            console.log(`\u{1F9FE} Indica\xE7\xE3o registrada: ${trackingSrc} -> ${email} (${planoId}, comiss\xE3o ${item.comissaoCentavos} centavos).`);
          }
        }
      } catch (indErr) {
        console.error("Erro ao registrar indica\xE7\xE3o/comiss\xE3o:", indErr);
      }
    }
    if (!gravouDireto) {
      await gravarAssinaturaPendenteRest(email, {
        email,
        nome,
        ...dadosAtualizacao,
        createdAt: agoraIso
      });
      console.log(`\u{1F4CB} Assinatura pendente gravada para ${email} (${planoId}, ${novoStatus}). Ser\xE1 aplicada no login/cadastro.`);
    }
    return res.status(200).json({
      received: true,
      planoId,
      status: novoStatus,
      validade: validadeData,
      email,
      via
    });
  } catch (err) {
    console.error("\u274C Erro ao processar Webhook Kiwify:", err);
    return res.status(500).json({ error: "Erro interno ao processar webhook Kiwify", message: err.message });
  }
});
var geminiApiKey = process.env.GEMINI_API_KEY || "";
var ai = new GoogleGenAI({ apiKey: geminiApiKey });
async function autenticarUsuario(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.split("Bearer ")[1].trim();
  if (!token) return null;
  try {
    if (firebaseAdminInitialized) {
      const decoded = await getAdminAuth().verifyIdToken(token);
      return { uid: decoded.uid, email: decoded.email };
    }
  } catch (err) {
    console.warn("Aviso ao verificar ID Token com firebase-admin:", err);
  }
  try {
    const parts = token.split(".");
    if (parts.length === 3) {
      const payload = JSON.parse(Buffer.from(parts[1], "base64").toString("utf-8"));
      const uid = payload.user_id || payload.sub;
      if (uid) {
        return { uid, email: payload.email };
      }
    }
  } catch {
  }
  return null;
}
var cacheUsoIa = {};
async function obterUsoMensal(uid, mes) {
  const chave = `${uid}_${mes}`;
  if (firebaseAdminInitialized) {
    try {
      const docSnap = await dbAdminNomeado3().collection("uso_ia").doc(uid).collection("meses").doc(mes).get();
      if (docSnap.exists) {
        const data = docSnap.data();
        const qtd = data?.quantidade || 0;
        cacheUsoIa[chave] = { usado: qtd, ultimaData: (/* @__PURE__ */ new Date()).toISOString() };
        return qtd;
      }
    } catch (e) {
      console.warn("Aviso ao consultar uso_ia no Firestore:", e);
    }
  }
  return cacheUsoIa[chave]?.usado || 0;
}
async function incrementarUsoMensal(uid, mes, limite) {
  const chave = `${uid}_${mes}`;
  const novoValor = await obterUsoMensal(uid, mes) + 1;
  cacheUsoIa[chave] = { usado: novoValor, ultimaData: (/* @__PURE__ */ new Date()).toISOString() };
  if (firebaseAdminInitialized) {
    try {
      await dbAdminNomeado3().collection("uso_ia").doc(uid).collection("meses").doc(mes).set({
        uid,
        mes,
        quantidade: novoValor,
        limite,
        atualizadoEm: (/* @__PURE__ */ new Date()).toISOString()
      }, { merge: true });
    } catch (e) {
      console.warn("Aviso ao registrar uso_ia no Firestore:", e);
    }
  }
  return novoValor;
}
app2.get("/api/stripe/config", (_req, res) => {
  const isConfigured = !!stripe;
  const isLive = isConfigured && stripeSecretKey.startsWith("sk_live_");
  const appUrl = process.env.APP_URL || `http://localhost:${PORT}`;
  res.json({
    configured: isConfigured,
    publishableKey: stripePublishableKey || process.env.VITE_STRIPE_PUBLISHABLE_KEY || "",
    secretKeyMasked: stripeSecretKey ? `${stripeSecretKey.slice(0, 7)}...${stripeSecretKey.slice(-4)}` : "",
    hasSecretKey: !!stripeSecretKey,
    hasWebhookSecret: !!(stripeWebhookSecret || process.env.STRIPE_WEBHOOK_SECRET),
    webhookUrl: `${appUrl}/api/stripe/webhook`,
    mode: isConfigured ? isLive ? "live" : "test" : "simulator",
    moeda: "BRL",
    metodosPagamento: ["card", "pix"],
    parcelamentoMaximo: 12,
    mensagem: isConfigured ? `Stripe conectado em modo ${isLive ? "PRODU\xC7\xC3O (Live)" : "TESTES (Sandbox)"}.` : "Stripe em modo simulador inteligente. Insira sua STRIPE_SECRET_KEY para ativar pagamentos reais.",
    planos: {
      mensal: {
        id: "mensal",
        nome: "Plano Mensal",
        valorCentavos: 6990,
        // R$ 69,90
        valorFormatado: "R$ 69,90",
        portalPaciente: false
      },
      anual: {
        id: "anual",
        nome: "Plano Anual",
        valorCentavos: 59880,
        // R$ 598,80 (12x de R$ 49,90)
        valorFormatado: "R$ 598,80 (12x de R$ 49,90)",
        portalPaciente: true
      }
    }
  });
});
app2.post("/api/stripe/test-connection", async (req, res) => {
  try {
    const { secretKey } = req.body || {};
    const chaveParaTestar = secretKey && secretKey.trim() || stripeSecretKey;
    if (!chaveParaTestar) {
      return res.status(400).json({
        ok: false,
        erro: "Nenhuma chave fornecida ou configurada. Insira uma chave iniciando em sk_test_ ou sk_live_."
      });
    }
    const testStripe = new Stripe(chaveParaTestar.trim(), {
      apiVersion: "2025-01-27.acacia"
    });
    const balance = await testStripe.balance.retrieve();
    const isLive = chaveParaTestar.trim().startsWith("sk_live_");
    return res.json({
      ok: true,
      livemode: balance.livemode || isLive,
      modo: balance.livemode || isLive ? "live" : "test",
      moedasDisponiveis: balance.available?.map((b) => b.currency.toUpperCase()) || ["BRL"],
      mensagem: `Conex\xE3o validada com sucesso! Conta Stripe ativa em modo ${isLive ? "Produ\xE7\xE3o (Live)" : "Testes (Sandbox)"}.`
    });
  } catch (err) {
    console.warn("\u26A0\uFE0F Falha ao testar chave Stripe:", err.message);
    let detalhe = err.message || "Erro de autentica\xE7\xE3o com a Stripe.";
    if (err.type === "StripeAuthenticationError") {
      detalhe = "Chave secreta inv\xE1lida. Verifique os caracteres copiados do painel da Stripe (deve iniciar com sk_test_ ou sk_live_).";
    } else if (err.code === "api_key_expired") {
      detalhe = "Esta chave de API expirou ou foi revogada no painel da Stripe.";
    }
    return res.status(400).json({
      ok: false,
      erro: detalhe
    });
  }
});
app2.post("/api/stripe/save-config", async (req, res) => {
  try {
    const { secretKey, publishableKey, webhookSecret } = req.body || {};
    const novaSecretKey = typeof secretKey === "string" ? secretKey.trim() : stripeSecretKey;
    const novaPubKey = typeof publishableKey === "string" ? publishableKey.trim() : stripePublishableKey;
    const novoWebhook = typeof webhookSecret === "string" ? webhookSecret.trim() : stripeWebhookSecret;
    if (novaSecretKey && !novaSecretKey.includes("sua_chave_secreta")) {
      try {
        const testStripe = new Stripe(novaSecretKey, {
          apiVersion: "2025-01-27.acacia"
        });
        await testStripe.balance.retrieve();
      } catch (err) {
        let msg = err.message || "Chave da Stripe inv\xE1lida.";
        if (err.type === "StripeAuthenticationError") {
          msg = "Chave secreta inv\xE1lida. N\xE3o foi poss\xEDvel autenticar na API da Stripe. Verifique a chave sk_test_ ou sk_live_.";
        }
        return res.status(400).json({
          ok: false,
          erro: msg
        });
      }
    }
    stripeSecretKey = novaSecretKey;
    stripePublishableKey = novaPubKey;
    stripeWebhookSecret = novoWebhook;
    process.env.STRIPE_SECRET_KEY = novaSecretKey;
    if (novaPubKey) process.env.VITE_STRIPE_PUBLISHABLE_KEY = novaPubKey;
    if (novoWebhook) process.env.STRIPE_WEBHOOK_SECRET = novoWebhook;
    stripe = criarInstanciaStripe(novaSecretKey);
    const vars = {
      STRIPE_SECRET_KEY: novaSecretKey
    };
    if (novaPubKey) vars.VITE_STRIPE_PUBLISHABLE_KEY = novaPubKey;
    if (novoWebhook) vars.STRIPE_WEBHOOK_SECRET = novoWebhook;
    salvarVariaveisNoEnv(vars);
    const isConfigured = !!stripe;
    const isLive = isConfigured && stripeSecretKey.startsWith("sk_live_");
    console.log(`\u2705 Configura\xE7\xF5es Stripe salvas! Modo: ${isConfigured ? isLive ? "Live" : "Testes" : "Simulador"}`);
    return res.json({
      ok: true,
      configurado: isConfigured,
      modo: isConfigured ? isLive ? "live" : "test" : "simulator",
      mensagem: isConfigured ? `Stripe configurado e ativado com sucesso em modo ${isLive ? "PRODU\xC7\xC3O (Live)" : "TESTES (Sandbox)"}!` : "Configura\xE7\xE3o redefinida para modo Simulador/Sandbox inteligente."
    });
  } catch (err) {
    console.error("Erro ao salvar configura\xE7\xE3o Stripe:", err);
    return res.status(500).json({
      ok: false,
      erro: err.message || "Falha ao salvar configura\xE7\xF5es do Stripe."
    });
  }
});
app2.post("/api/stripe/create-checkout-session", async (req, res) => {
  try {
    const {
      planoId,
      metodoPagamento = "all",
      usuarioUid,
      usuarioEmail,
      usuarioNome
    } = req.body;
    const isAnual = planoId === "anual";
    const valorCentavos = isAnual ? 59880 : 6990;
    const nomePlano = isAnual ? "TricoCalazans \u2014 Plano Cl\xEDnico Anual" : "TricoCalazans \u2014 Plano Cl\xEDnico Mensal";
    const descricaoPlano = isAnual ? "Acesso completo por 1 ano + Envio de Acesso ao Portal do Paciente + Atlas HD" : "Acesso completo por 30 dias + Atlas HD (Sem Portal do Paciente)";
    const appUrl = process.env.APP_URL || `http://localhost:${PORT}`;
    if (stripe) {
      const paymentMethodTypes = metodoPagamento === "pix" || metodoPagamento === "all" ? ["card", "pix"] : ["card"];
      const sessionParams = {
        payment_method_types: paymentMethodTypes,
        mode: "payment",
        customer_email: usuarioEmail || void 0,
        client_reference_id: usuarioUid || void 0,
        line_items: [
          {
            price_data: {
              currency: "brl",
              product_data: {
                name: nomePlano,
                description: descricaoPlano,
                metadata: {
                  planoId: isAnual ? "anual" : "mensal",
                  portalPaciente: isAnual ? "true" : "false"
                }
              },
              unit_amount: valorCentavos
            },
            quantity: 1
          }
        ],
        metadata: {
          usuarioUid: usuarioUid || "",
          usuarioEmail: usuarioEmail || "",
          usuarioNome: usuarioNome || "",
          planoId: isAnual ? "anual" : "mensal",
          ciclo: isAnual ? "anual" : "mensal",
          portalPaciente: isAnual ? "true" : "false"
        },
        success_url: `${appUrl}/planos?stripe_status=sucesso&session_id={CHECKOUT_SESSION_ID}&plano=${isAnual ? "anual" : "mensal"}`,
        cancel_url: `${appUrl}/planos?stripe_status=cancelado`
      };
      const session = await stripe.checkout.sessions.create(sessionParams);
      return res.json({
        sucesso: true,
        sessionId: session.id,
        url: session.url,
        modo: "stripe_oficial"
      });
    }
    const simulatedSessionId = `cs_test_${Math.random().toString(36).substring(2, 15)}_${Date.now()}`;
    const codigoPixSimulado = `00020126580014br.gov.bcb.pix0136${Math.random().toString(36).substring(2, 14)}-tricocalazans520400005303986540${(valorCentavos / 100).toFixed(2)}5802BR5925TRICOCALAZANS DIGITAL6009SAO PAULO62070503***6304`;
    return res.json({
      sucesso: true,
      sessionId: simulatedSessionId,
      modo: "stripe_sandbox",
      plano: {
        id: isAnual ? "anual" : "mensal",
        nome: nomePlano,
        valorTotal: valorCentavos / 100,
        portalPaciente: isAnual
      },
      pix: {
        codigoCopiaECola: codigoPixSimulado,
        expiracaoMinutos: 30
      },
      aviso: "Chave STRIPE_SECRET_KEY n\xE3o detectada nas vari\xE1veis de ambiente. Simula\xE7\xE3o de checkout Stripe ativa com sucesso."
    });
  } catch (error) {
    console.error("Erro ao criar sess\xE3o de checkout Stripe:", error);
    return res.status(500).json({
      sucesso: false,
      erro: error.message || "Falha ao processar checkout Stripe"
    });
  }
});
app2.post("/api/stripe/verify-session", async (req, res) => {
  try {
    const { sessionId, usuarioUid } = req.body;
    if (!sessionId) {
      return res.status(400).json({ sucesso: false, erro: "Session ID \xE9 obrigat\xF3rio." });
    }
    if (stripe) {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      const isPago = session.payment_status === "paid" || session.status === "complete";
      const planoId = session.metadata?.planoId || "anual";
      const ciclo = session.metadata?.ciclo || "anual";
      const uid = usuarioUid || session.metadata?.usuarioUid || session.client_reference_id;
      if (isPago && uid && firebaseAdminInitialized) {
        try {
          const dbAdmin = dbAdminNomeado3();
          await dbAdmin.collection("usuarios_profissionais").doc(uid).set({
            planoId,
            planoStatus: "ativo",
            planoCiclo: ciclo,
            planoMetodo: session.payment_method_types?.[0] || "stripe",
            planoValidade: ciclo === "anual" ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1e3).toISOString() : new Date(Date.now() + 30 * 24 * 60 * 60 * 1e3).toISOString(),
            stripeCustomerId: typeof session.customer === "string" ? session.customer : void 0,
            stripeSubscriptionId: typeof session.subscription === "string" ? session.subscription : session.id,
            updatedAt: (/* @__PURE__ */ new Date()).toISOString()
          }, { merge: true });
          console.log(`\u2705 Sess\xE3o ${sessionId} validada e plano atualizado no Firestore para ${uid}`);
        } catch (fsErr) {
          console.error("Aviso ao sincronizar plano no Firestore:", fsErr);
        }
      }
      return res.json({
        sucesso: true,
        pago: isPago,
        planoId,
        ciclo,
        sessionId: session.id,
        customerId: session.customer
      });
    }
    return res.json({
      sucesso: true,
      pago: true,
      planoId: "anual",
      ciclo: "anual",
      modo: "sandbox"
    });
  } catch (err) {
    console.error("Erro ao verificar sess\xE3o Stripe:", err);
    return res.status(500).json({
      sucesso: false,
      erro: err.message || "Erro ao validar sess\xE3o Stripe"
    });
  }
});
app2.post("/api/stripe/create-portal-session", async (req, res) => {
  try {
    const { customerId } = req.body;
    const appUrl = process.env.APP_URL || `http://localhost:${PORT}`;
    if (stripe && customerId) {
      const portalSession = await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: `${appUrl}?tela=planos`
      });
      return res.json({ sucesso: true, url: portalSession.url });
    }
    return res.status(400).json({
      sucesso: false,
      erro: "Stripe ou ID de cliente n\xE3o configurado."
    });
  } catch (err) {
    console.error("Erro ao criar portal session:", err);
    return res.status(500).json({ sucesso: false, erro: err.message });
  }
});
app2.get("/api/sessoes", async (req, res) => {
  try {
    const userId = req.query.userId || void 0;
    const sessoes = await listarSessoesSql(userId);
    return res.json({ sucesso: true, sessoes });
  } catch (error) {
    console.error("Erro na rota GET /api/sessoes:", error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao buscar sess\xF5es." });
  }
});
app2.get("/api/sessoes/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const sessao = await obterSessaoSql(id);
    if (!sessao) {
      return res.status(404).json({ sucesso: false, erro: "Sess\xE3o n\xE3o encontrada." });
    }
    return res.json({ sucesso: true, sessao });
  } catch (error) {
    console.error(`Erro na rota GET /api/sessoes/${req.params.id}:`, error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao buscar sess\xE3o." });
  }
});
app2.post("/api/sessoes", async (req, res) => {
  try {
    const payload = req.body;
    if (!payload || !payload.id || !payload.imageUrl) {
      return res.status(400).json({ sucesso: false, erro: "Dados incompletos da sess\xE3o." });
    }
    const gravado = await salvarSessaoSql(payload);
    return res.json({ sucesso: true, sessao: gravado });
  } catch (error) {
    console.error("Erro na rota POST /api/sessoes:", error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao salvar sess\xE3o." });
  }
});
app2.delete("/api/sessoes/:id", async (req, res) => {
  try {
    const { id } = req.params;
    await deletarSessaoSql(id);
    return res.json({ sucesso: true });
  } catch (error) {
    console.error(`Erro na rota DELETE /api/sessoes/${req.params.id}:`, error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao remover sess\xE3o." });
  }
});
app2.get("/api/pacientes", async (req, res) => {
  try {
    const userId = req.query.userId || void 0;
    const lista = await listarPacientesSql(userId);
    return res.json({ sucesso: true, pacientes: lista });
  } catch (error) {
    console.error("Erro na rota GET /api/pacientes:", error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao buscar pacientes." });
  }
});
app2.post("/api/pacientes", async (req, res) => {
  try {
    const payload = req.body;
    if (!payload || !payload.id || !payload.nome) {
      return res.status(400).json({ sucesso: false, erro: "Dados incompletos do paciente." });
    }
    const gravado = await salvarPacienteSql(payload);
    return res.json({ sucesso: true, paciente: gravado });
  } catch (error) {
    console.error("Erro na rota POST /api/pacientes:", error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao salvar paciente." });
  }
});
app2.delete("/api/pacientes/:id", async (req, res) => {
  try {
    const { id } = req.params;
    await deletarPacienteSql(id);
    return res.json({ sucesso: true });
  } catch (error) {
    console.error(`Erro na rota DELETE /api/pacientes/${req.params.id}:`, error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao excluir paciente." });
  }
});
app2.post("/api/users/sync", async (req, res) => {
  try {
    const { uid, email, nome } = req.body || {};
    if (!uid || !email) {
      return res.status(400).json({ sucesso: false, erro: "UID e email s\xE3o obrigat\xF3rios." });
    }
    const usuario = await getOrCreateUser(uid, email, nome);
    return res.json({ sucesso: true, usuario });
  } catch (error) {
    console.error("Erro na rota POST /api/users/sync:", error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao sincronizar usu\xE1rio." });
  }
});
app2.get("/api/users/:uid", async (req, res) => {
  try {
    const { uid } = req.params;
    const usuario = await getUserByUid(uid);
    if (!usuario) {
      return res.status(404).json({ sucesso: false, erro: "Usu\xE1rio n\xE3o encontrado." });
    }
    return res.json({ sucesso: true, usuario });
  } catch (error) {
    console.error(`Erro na rota GET /api/users/${req.params.uid}:`, error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao buscar usu\xE1rio." });
  }
});
app2.get("/api/atlas/config", (_req, res) => {
  try {
    const config = obterConfigAtlasServer();
    return res.json({ sucesso: true, ...config });
  } catch (error) {
    console.error("Erro na rota GET /api/atlas/config:", error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao buscar configura\xE7\xE3o do Atlas." });
  }
});
app2.post("/api/atlas/config", async (req, res) => {
  try {
    const { removidos, customizados } = req.body || {};
    const atualizado = await salvarConfigAtlasServer(removidos, customizados);
    return res.json({ sucesso: true, config: atualizado });
  } catch (error) {
    console.error("Erro na rota POST /api/atlas/config:", error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao salvar configura\xE7\xE3o do Atlas." });
  }
});
app2.get("/api/atlas/fotos", (_req, res) => {
  try {
    const fotos = obterFotosAtlasServer();
    return res.json({ sucesso: true, fotos });
  } catch (error) {
    console.error("Erro na rota GET /api/atlas/fotos:", error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao buscar fotos do Atlas." });
  }
});
app2.get("/api/atlas/fotos/:casoId", (req, res) => {
  try {
    const { casoId } = req.params;
    const fotos = obterFotosAtlasServer(casoId);
    return res.json({ sucesso: true, casoId, fotos });
  } catch (error) {
    console.error(`Erro na rota GET /api/atlas/fotos/${req.params.casoId}:`, error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao buscar fotos do caso." });
  }
});
app2.post("/api/atlas/fotos", async (req, res) => {
  try {
    const { casoId, fotos, lote } = req.body || {};
    if (lote && typeof lote === "object") {
      const qtd = await salvarLoteFotosServer(lote);
      return res.json({ sucesso: true, casosAtualizados: qtd });
    }
    if (!casoId || !Array.isArray(fotos)) {
      return res.status(400).json({ sucesso: false, erro: "casoId e array de fotos s\xE3o obrigat\xF3rios." });
    }
    const salvas = await salvarFotosCasoServer(casoId, fotos);
    return res.json({ sucesso: true, casoId, fotos: salvas });
  } catch (error) {
    console.error("Erro na rota POST /api/atlas/fotos:", error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao salvar fotos do Atlas." });
  }
});
app2.delete("/api/atlas/fotos/:casoId", async (req, res) => {
  try {
    const { casoId } = req.params;
    await removerFotosCasoServer(casoId);
    return res.json({ sucesso: true, casoId });
  } catch (error) {
    console.error(`Erro na rota DELETE /api/atlas/fotos/${req.params.casoId}:`, error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao remover fotos do caso." });
  }
});
app2.get("/api/indicacoes/config", async (_req, res) => {
  try {
    const config = await obterConfigIndicacoesServer();
    return res.json({ sucesso: true, config });
  } catch (error) {
    console.error("Erro na rota GET /api/indicacoes/config:", error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao buscar configura\xE7\xE3o." });
  }
});
app2.post("/api/indicacoes/config", async (req, res) => {
  try {
    const {
      porcentagemPadrao,
      cupomPadrao,
      diasBonusPadrao,
      linkDescontoMensal,
      linkDescontoAnual,
      influenciadores
    } = req.body || {};
    const atualizado = await salvarConfigIndicacoesServer({
      porcentagemPadrao: Number(porcentagemPadrao) || 10,
      cupomPadrao: (cupomPadrao || "TRICO10").toUpperCase().trim(),
      diasBonusPadrao: Number(diasBonusPadrao) || 30,
      linkDescontoMensal: (linkDescontoMensal || "https://pay.kiwify.com.br/JafJtAb").trim(),
      linkDescontoAnual: (linkDescontoAnual || "https://pay.kiwify.com.br/hXCpAZt").trim(),
      influenciadores: Array.isArray(influenciadores) ? influenciadores : []
    });
    return res.json({ sucesso: true, config: atualizado });
  } catch (error) {
    console.error("Erro na rota POST /api/indicacoes/config:", error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao salvar configura\xE7\xE3o." });
  }
});
app2.get("/api/indicacoes/minhas", async (req, res) => {
  try {
    const email = (req.query.email || "").toLowerCase().trim();
    if (!email) {
      return res.status(400).json({ sucesso: false, erro: "E-mail \xE9 obrigat\xF3rio." });
    }
    const regra = obterRegraParaUsuarioServer(email);
    const historico = await listarHistoricoIndicacoesServer(email);
    const totalIndicados = historico.length;
    const diasGanhosTotal = historico.reduce((acc, curr) => acc + (curr.diasConcedidos || 0), 0);
    return res.json({
      sucesso: true,
      regra,
      metricas: {
        totalIndicados,
        diasGanhosTotal,
        ehInfluenciador: regra.ehInfluenciador,
        porcentagemDesconto: regra.porcentagemDesconto,
        codigoCupom: regra.codigoCupom,
        linkDescontoMensal: regra.linkDescontoMensal,
        linkDescontoAnual: regra.linkDescontoAnual,
        historico
      }
    });
  } catch (error) {
    console.error("Erro na rota GET /api/indicacoes/minhas:", error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao buscar dados do indicador." });
  }
});
app2.get("/api/indicacoes/todas", async (_req, res) => {
  try {
    const historico = await listarHistoricoIndicacoesServer();
    return res.json({ sucesso: true, historico });
  } catch (error) {
    console.error("Erro na rota GET /api/indicacoes/todas:", error);
    return res.status(500).json({ sucesso: false, erro: error.message || "Falha ao buscar hist\xF3rico de indica\xE7\xF5es." });
  }
});
var COLECAO_CAMPANHAS = "campanhas_convite";
var COLECAO_RESGATES = "resgates_convite";
var ErroConvite = class extends Error {
  constructor(status, codigoErro, mensagem) {
    super(mensagem);
    this.status = status;
    this.codigoErro = codigoErro;
  }
};
function responderErroConvite(res, erro, contexto) {
  if (erro instanceof ErroConvite) {
    return res.status(erro.status).json({ sucesso: false, erro: erro.message, codigoErro: erro.codigoErro });
  }
  console.error(`Erro em ${contexto}:`, erro);
  return res.status(500).json({
    sucesso: false,
    erro: "Erro interno ao processar o convite. Tente novamente em instantes.",
    codigoErro: "erro_servidor"
  });
}
function exigirFirebaseAdmin() {
  if (!firebaseAdminInitialized || !firebaseAdminComCredencial || !getAdminApps3().length) {
    throw new ErroConvite(
      503,
      "servidor_sem_credencial",
      "O servidor est\xE1 sem a credencial do Firebase Admin (FIREBASE_SERVICE_ACCOUNT). O link de acesso n\xE3o pode ser processado agora."
    );
  }
}
async function autenticarEstrito(req) {
  exigirFirebaseAdmin();
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new ErroConvite(401, "nao_autenticado", "Fa\xE7a login para continuar.");
  }
  const token = authHeader.split("Bearer ")[1].trim();
  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    return { uid: decoded.uid, email: decoded.email, nome: decoded.name };
  } catch {
    throw new ErroConvite(401, "token_invalido", "Sua sess\xE3o expirou. Saia e entre novamente.");
  }
}
async function autenticarAdminEstrito(req) {
  const usuario = await autenticarEstrito(req);
  if (!ehAdminEmail(usuario.email)) {
    throw new ErroConvite(403, "admin", "Esta \xE1rea \xE9 exclusiva de administradores.");
  }
  return usuario;
}
function validarCodigoCampanha(codigo) {
  const limpo = String(codigo || "").trim();
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(limpo)) {
    throw new ErroConvite(404, "nao_encontrada", "Este link de convite n\xE3o existe ou foi removido.");
  }
  return limpo;
}
function estadoCampanha(campanha) {
  if (!campanha.ativo) return "pausada";
  if (campanha.resgatarAte && new Date(campanha.resgatarAte).getTime() < Date.now()) return "expirada";
  if ((campanha.vagasUsadas || 0) >= (campanha.vagasTotal || 0)) return "esgotada";
  return "ativa";
}
function campanhaPublica(campanha) {
  return {
    codigo: campanha.codigo,
    nome: campanha.nome,
    dias: campanha.dias,
    vagasTotal: campanha.vagasTotal,
    vagasRestantes: Math.max(0, (campanha.vagasTotal || 0) - (campanha.vagasUsadas || 0)),
    limitePacientes: campanha.limitePacientes ?? null,
    recursos: campanha.recursos,
    estado: estadoCampanha(campanha),
    resgatarAte: campanha.resgatarAte || null
  };
}
function campanhaAdmin(campanha) {
  return {
    ...campanhaPublica(campanha),
    vagasUsadas: campanha.vagasUsadas || 0,
    ativo: !!campanha.ativo,
    criadoEm: campanha.criadoEm,
    atualizadoEm: campanha.atualizadoEm
  };
}
function inteiroEntre(valor, padrao, minimo, maximo) {
  const numero = Math.round(Number(valor));
  if (!Number.isFinite(numero)) return padrao;
  return Math.min(maximo, Math.max(minimo, numero));
}
app2.get("/api/convite/:codigo", async (req, res) => {
  try {
    exigirFirebaseAdmin();
    const codigo = validarCodigoCampanha(req.params.codigo);
    const snap = await dbAdminNomeado3().collection(COLECAO_CAMPANHAS).doc(codigo).get();
    if (!snap.exists) {
      throw new ErroConvite(404, "nao_encontrada", "Este link de convite n\xE3o existe ou foi removido.");
    }
    return res.json({ sucesso: true, campanha: campanhaPublica(snap.data()) });
  } catch (erro) {
    return responderErroConvite(res, erro, "GET /api/convite/:codigo");
  }
});
app2.post("/api/convite/:codigo/resgatar", async (req, res) => {
  try {
    const usuario = await autenticarEstrito(req);
    const codigo = validarCodigoCampanha(req.params.codigo);
    if (ehAdminEmail(usuario.email)) {
      throw new ErroConvite(403, "admin", "Contas de administrador j\xE1 t\xEAm acesso total e n\xE3o resgatam convites.");
    }
    const db3 = dbAdminNomeado3();
    const campanhaRef = db3.collection(COLECAO_CAMPANHAS).doc(codigo);
    const resgateRef = db3.collection(COLECAO_RESGATES).doc(`${codigo}_${usuario.uid}`);
    const usuarioRef = db3.collection("usuarios_profissionais").doc(usuario.uid);
    const resultado = await db3.runTransaction(async (transacao) => {
      const [campanhaSnap, resgateSnap, usuarioSnap] = await Promise.all([
        transacao.get(campanhaRef),
        transacao.get(resgateRef),
        transacao.get(usuarioRef)
      ]);
      if (!campanhaSnap.exists) {
        throw new ErroConvite(404, "nao_encontrada", "Este link de convite n\xE3o existe ou foi removido.");
      }
      const campanha = campanhaSnap.data();
      const estado = estadoCampanha(campanha);
      if (estado === "pausada") {
        throw new ErroConvite(409, "campanha_pausada", "Este convite est\xE1 pausado no momento.");
      }
      if (estado === "expirada") {
        throw new ErroConvite(409, "campanha_expirada", "O prazo para resgatar este convite terminou.");
      }
      if (estado === "esgotada") {
        throw new ErroConvite(409, "vagas_esgotadas", "As vagas deste convite j\xE1 foram todas preenchidas.");
      }
      if (resgateSnap.exists) {
        throw new ErroConvite(409, "ja_resgatou", "Voc\xEA j\xE1 resgatou este convite com esta conta.");
      }
      const perfilAtual = usuarioSnap.exists ? usuarioSnap.data() : null;
      if (perfilAtual && ehAdminEmail(perfilAtual.email)) {
        throw new ErroConvite(403, "admin", "Contas de administrador j\xE1 t\xEAm acesso total e n\xE3o resgatam convites.");
      }
      const planoAtual = String(perfilAtual?.planoId || "gratuito").toLowerCase();
      const statusAtual = String(perfilAtual?.planoStatus || "trial").toLowerCase();
      const validadeAtual = perfilAtual?.planoValidade ? new Date(perfilAtual.planoValidade).getTime() : null;
      const acessoVigente = planoAtual !== "gratuito" && (statusAtual === "ativo" || statusAtual === "trial") && (validadeAtual === null || validadeAtual > Date.now());
      if (acessoVigente) {
        if (perfilAtual?.planoMetodo === "convite") {
          throw new ErroConvite(
            409,
            "acesso_ativo",
            `Voc\xEA j\xE1 tem um acesso gratuito ativo at\xE9 ${new Date(validadeAtual).toLocaleDateString("pt-BR")}.`
          );
        }
        throw new ErroConvite(
          409,
          "plano_pago_ativo",
          "Voc\xEA j\xE1 tem um plano ativo. O convite n\xE3o substitui sua assinatura atual."
        );
      }
      const agora = /* @__PURE__ */ new Date();
      const validade = new Date(agora.getTime() + campanha.dias * 24 * 60 * 60 * 1e3);
      const recursos = mesclarRecursos(CONFIG_PLANOS_PADRAO.degustacao.recursos, campanha.recursos);
      const nome = perfilAtual?.nome || usuario.nome || "Especialista em Tricologia";
      const email = (perfilAtual?.email || usuario.email || "").toLowerCase();
      transacao.set(resgateRef, {
        codigo,
        uid: usuario.uid,
        nome,
        email,
        resgatadoEm: agora.toISOString(),
        validade: validade.toISOString()
      });
      transacao.update(campanhaRef, {
        vagasUsadas: (campanha.vagasUsadas || 0) + 1,
        atualizadoEm: agora.toISOString()
      });
      transacao.set(
        usuarioRef,
        {
          uid: usuario.uid,
          nome,
          email,
          planoId: "degustacao",
          planoStatus: "trial",
          planoCiclo: "mensal",
          planoMetodo: "convite",
          planoIniciadoEm: agora.toISOString(),
          planoValidade: validade.toISOString(),
          campanhaCodigo: codigo,
          planoLimitePacientes: campanha.limitePacientes ?? null,
          planoRecursos: recursos,
          createdAt: perfilAtual?.createdAt || agora.toISOString(),
          updatedAt: agora.toISOString()
        },
        { merge: true }
      );
      return {
        sucesso: true,
        nomeCampanha: campanha.nome,
        dias: campanha.dias,
        validade: validade.toISOString(),
        limitePacientes: campanha.limitePacientes ?? null,
        recursos
      };
    });
    return res.json(resultado);
  } catch (erro) {
    return responderErroConvite(res, erro, "POST /api/convite/:codigo/resgatar");
  }
});
app2.get("/api/admin/campanhas", async (req, res) => {
  try {
    await autenticarAdminEstrito(req);
    const snapshot = await dbAdminNomeado3().collection(COLECAO_CAMPANHAS).orderBy("criadoEm", "desc").limit(100).get();
    const campanhas = snapshot.docs.map((documento) => campanhaAdmin(documento.data()));
    return res.json({ sucesso: true, campanhas });
  } catch (erro) {
    return responderErroConvite(res, erro, "GET /api/admin/campanhas");
  }
});
app2.post("/api/admin/campanhas", async (req, res) => {
  try {
    const admin = await autenticarAdminEstrito(req);
    const corpo = req.body || {};
    const nome = String(corpo.nome || "").trim().slice(0, 120);
    if (!nome) {
      throw new ErroConvite(400, "dados_invalidos", "D\xEA um nome para a campanha.");
    }
    let resgatarAte = null;
    if (corpo.resgatarAte) {
      const data = new Date(corpo.resgatarAte);
      if (!Number.isFinite(data.getTime())) {
        throw new ErroConvite(400, "dados_invalidos", "Data limite para resgatar inv\xE1lida.");
      }
      resgatarAte = data.toISOString();
    }
    const limitePacientes = corpo.limitePacientes === null ? null : inteiroEntre(corpo.limitePacientes, 10, 0, 1e6);
    const agora = (/* @__PURE__ */ new Date()).toISOString();
    const dadosBase = {
      nome,
      dias: inteiroEntre(corpo.dias, 7, 1, 365),
      vagasTotal: inteiroEntre(corpo.vagasTotal, 15, 1, 1e4),
      vagasUsadas: 0,
      limitePacientes,
      recursos: mesclarRecursos(CONFIG_PLANOS_PADRAO.degustacao.recursos, corpo.recursos),
      ativo: corpo.ativo !== false,
      resgatarAte,
      criadoEm: agora,
      atualizadoEm: agora,
      criadoPor: admin.email || admin.uid
    };
    const db3 = dbAdminNomeado3();
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      const codigo = randomBytes(9).toString("base64url");
      try {
        await db3.collection(COLECAO_CAMPANHAS).doc(codigo).create({ ...dadosBase, codigo });
        return res.status(201).json({
          sucesso: true,
          campanha: campanhaAdmin({ ...dadosBase, codigo })
        });
      } catch (erro) {
        if (erro?.code !== 6 && erro?.code !== "already-exists") throw erro;
      }
    }
    throw new ErroConvite(500, "erro_servidor", "N\xE3o foi poss\xEDvel gerar um c\xF3digo \xFAnico. Tente novamente.");
  } catch (erro) {
    return responderErroConvite(res, erro, "POST /api/admin/campanhas");
  }
});
app2.post("/api/admin/campanhas/:codigo/ativo", async (req, res) => {
  try {
    await autenticarAdminEstrito(req);
    const codigo = validarCodigoCampanha(req.params.codigo);
    const ativo = req.body?.ativo === true;
    const ref2 = dbAdminNomeado3().collection(COLECAO_CAMPANHAS).doc(codigo);
    const snap = await ref2.get();
    if (!snap.exists) {
      throw new ErroConvite(404, "nao_encontrada", "Campanha n\xE3o encontrada.");
    }
    await ref2.update({ ativo, atualizadoEm: (/* @__PURE__ */ new Date()).toISOString() });
    const atualizado = await ref2.get();
    return res.json({ sucesso: true, campanha: campanhaAdmin(atualizado.data()) });
  } catch (erro) {
    return responderErroConvite(res, erro, "POST /api/admin/campanhas/:codigo/ativo");
  }
});
app2.get("/api/admin/campanhas/:codigo/resgates", async (req, res) => {
  try {
    await autenticarAdminEstrito(req);
    const codigo = validarCodigoCampanha(req.params.codigo);
    const snapshot = await dbAdminNomeado3().collection(COLECAO_RESGATES).where("codigo", "==", codigo).get();
    const resgates = snapshot.docs.map((documento) => documento.data()).sort((a, b) => String(b.resgatadoEm).localeCompare(String(a.resgatadoEm)));
    return res.json({ sucesso: true, resgates });
  } catch (erro) {
    return responderErroConvite(res, erro, "GET /api/admin/campanhas/:codigo/resgates");
  }
});
app2.get("/api/exames/uso-ia", async (req, res) => {
  try {
    const usuario = await autenticarUsuario(req);
    if (!usuario) {
      return res.status(401).json({ sucesso: false, erro: "Usu\xE1rio n\xE3o autenticado." });
    }
    const mesAtual = (/* @__PURE__ */ new Date()).toISOString().substring(0, 7);
    const usado = await obterUsoMensal(usuario.uid, mesAtual);
    const limite = 40;
    return res.json({
      sucesso: true,
      usado,
      limite,
      mes: mesAtual
    });
  } catch (err) {
    console.error("Erro ao consultar uso_ia:", err);
    return res.status(500).json({ sucesso: false, erro: err.message || "Falha ao consultar uso da IA" });
  }
});
app2.post("/api/exames/transcrever-laudo", async (req, res) => {
  try {
    const usuario = await autenticarUsuario(req);
    if (!usuario) {
      return res.status(401).json({
        sucesso: false,
        erro: "Autentica\xE7\xE3o necess\xE1ria. Fa\xE7a login para utilizar a leitura de laudos por IA."
      });
    }
    let planoUsuario = req.body.planoId || "master";
    let statusUsuario = req.body.planoStatus || "trial";
    let perfilUsuario = null;
    let configsPlanos = null;
    if (firebaseAdminInitialized) {
      try {
        const db3 = dbAdminNomeado3();
        const [userDoc, configsSnap] = await Promise.all([
          db3.collection("usuarios_profissionais").doc(usuario.uid).get(),
          db3.collection("configuracoes_planos").get()
        ]);
        if (userDoc.exists) {
          perfilUsuario = userDoc.data();
          if (perfilUsuario?.planoId) planoUsuario = perfilUsuario.planoId;
          if (perfilUsuario?.planoStatus) statusUsuario = perfilUsuario.planoStatus;
        }
        const parciais = {};
        configsSnap.forEach((documento) => {
          parciais[documento.id] = documento.data();
        });
        configsPlanos = mesclarConfigsPlanos(parciais);
      } catch (e) {
        console.warn("Aviso ao consultar perfil/config de planos no Firestore:", e);
      }
    }
    const opcoesGate = {
      usuario: perfilUsuario || { planoId: planoUsuario, planoStatus: statusUsuario, email: usuario.email },
      configs: configsPlanos
    };
    const ehAdmin = ehAdminEmail(usuario.email);
    if (ehAdmin) {
      planoUsuario = "master";
      statusUsuario = "ativo";
    }
    if (!ehAdmin && !temPermissaoExamesIa(planoUsuario, statusUsuario, usuario.email, opcoesGate)) {
      return res.status(403).json({
        sucesso: false,
        erro: "A leitura de laudos por IA n\xE3o est\xE1 inclu\xEDda no seu plano atual (ou o plano expirou). Fa\xE7a upgrade para desbloquear."
      });
    }
    const mesAtual = (/* @__PURE__ */ new Date()).toISOString().substring(0, 7);
    const limite = ehAdmin ? 9999 : obterLimiteMensalIa(planoUsuario, statusUsuario, usuario.email, opcoesGate);
    const usado = await obterUsoMensal(usuario.uid, mesAtual);
    if (!ehAdmin && limite > 0 && usado >= limite) {
      return res.status(429).json({
        sucesso: false,
        erro: `Limite mensal de leituras de laudo por IA atingido (${usado}/${limite}). O lan\xE7amento manual continua dispon\xEDvel.`
      });
    }
    const { arquivoBase64, mimeType = "application/pdf" } = req.body;
    if (!arquivoBase64 || typeof arquivoBase64 !== "string") {
      return res.status(400).json({
        sucesso: false,
        erro: "Arquivo do laudo n\xE3o enviado ou formato inv\xE1lido."
      });
    }
    const base64Limpo = arquivoBase64.includes(";base64,") ? arquivoBase64.split(";base64,")[1] : arquivoBase64;
    if (!geminiApiKey && !process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        sucesso: false,
        erro: "Chave GEMINI_API_KEY n\xE3o configurada no servidor. Configure a vari\xE1vel de ambiente para habilitar a IA."
      });
    }
    const response = await ai.models.generateContent({
      model: "gemini-3.8-flash",
      contents: [
        {
          role: "user",
          parts: [
            { text: INSTRUCAO_SISTEMA_TRANSCRICAO_LAUDO },
            {
              inlineData: {
                data: base64Limpo,
                mimeType
              }
            }
          ]
        }
      ],
      config: {
        responseMimeType: "application/json"
      }
    });
    const respostaTexto = response.text || "";
    if (!respostaTexto.trim()) {
      return res.status(502).json({
        sucesso: false,
        erro: "A IA n\xE3o retornou dados para este documento. Verifique a nitidez do arquivo."
      });
    }
    let dadosJson;
    try {
      dadosJson = JSON.parse(respostaTexto);
    } catch {
      const semMarkdown = respostaTexto.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
      dadosJson = JSON.parse(semMarkdown);
    }
    if (!dadosJson || !Array.isArray(dadosJson.itens)) {
      return res.status(502).json({
        sucesso: false,
        erro: "Formato de resposta inesperado da IA. Tente novamente ou use o lan\xE7amento manual.",
        respostaBruta: respostaTexto
      });
    }
    const itensValidados = dadosJson.itens.map((it, index) => ({
      id: `item_${Date.now()}_${index}`,
      marcador: String(it.marcador || "Exame sem nome").trim(),
      valor: String(it.valor || "").trim(),
      valorNumerico: typeof it.valorNumerico === "number" ? it.valorNumerico : null,
      unidade: String(it.unidade || "").trim(),
      referenciaTexto: it.referenciaTexto ? String(it.referenciaTexto).trim() : "",
      referenciaMinima: typeof it.referenciaMinima === "number" ? it.referenciaMinima : null,
      referenciaMaxima: typeof it.referenciaMaxima === "number" ? it.referenciaMaxima : null,
      categoria: it.categoriaSugerida || "Outros",
      incerto: Boolean(it.incerto)
    }));
    const novoUsado = await incrementarUsoMensal(usuario.uid, mesAtual, limite);
    return res.json({
      sucesso: true,
      dados: {
        laboratorio: dadosJson.laboratorio || "",
        dataColeta: dadosJson.dataColeta || "",
        itens: itensValidados
      },
      respostaBruta: respostaTexto,
      usoAtual: {
        usado: novoUsado,
        limite,
        mes: mesAtual
      }
    });
  } catch (error) {
    console.error("Erro na transcri\xE7\xE3o de laudo com IA:", error);
    return res.status(500).json({
      sucesso: false,
      erro: error.message || "Erro interno ao processar laudo com IA"
    });
  }
});
async function startServer() {
  const isProduction = process.env.NODE_ENV === "production";
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app2.use(vite.middlewares);
  } else {
    app2.use(express.static("dist"));
    app2.get("*", (_req, res) => {
      res.sendFile("dist/index.html", { root: "." });
    });
  }
  app2.listen(PORT, "0.0.0.0", () => {
    console.log(`\u{1F680} TricoCalazans rodando em http://0.0.0.0:${PORT}`);
  });
}
startServer();
export {
  montarRequisicaoAssinaturaPendente
};
