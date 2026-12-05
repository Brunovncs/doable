import { texts } from "@/i18n";
import type { LocalRuntimeId } from "./connections";

const t = texts({
  en: {
    lmstudioRequires: "LM Studio with the local server turned on.",
    lmstudioHow: "OpenDoo talks to the LM Studio server on this computer. You can download, load and unload models right from here.",
    lmstudioStart: "Open LM Studio and turn on the server in the Developer tab, or run lms server start.",
    ollamaRequires: "Ollama installed, with a model downloaded.",
    ollamaHow: "OpenDoo uses the Ollama API on this computer. Models are downloaded by Ollama itself (ollama pull).",
    ollamaStart: "Install Ollama and download a model with ollama pull qwen3.5:9b.",
    qwen36Why: "The best with tools. Got them all right in OpenDoo's test.",
    gemma26Why: "Fast and the best at Portuguese.",
    gptOssWhy: "Fast, but weaker at Portuguese.",
    qwen35Why: "Fits on 8 GB cards.",
    gemma12Why: "Fits on 8 GB cards, good at Portuguese.",
    fitsGpu: "Fits on the graphics card",
    usesRam: "Uses RAM too, slower",
    tooHeavy: "Too heavy for this PC",
    context8: "8K",
    context16: "16K",
    context32: "32K",
    context64: "64K",
    precise: "Precise",
    balanced: "Balanced",
    loose: "Loose",
  },
  "pt-BR": {
    lmstudioRequires: "LM Studio com o servidor local ligado.",
    lmstudioHow: "O OpenDoo fala com o servidor do LM Studio neste computador. Dá para baixar, carregar e descarregar modelos daqui mesmo.",
    lmstudioStart: "Abra o LM Studio e ligue o servidor na aba Developer, ou rode lms server start.",
    ollamaRequires: "Ollama instalado, com um modelo baixado.",
    ollamaHow: "O OpenDoo usa a API do Ollama neste computador. Os modelos são baixados pelo próprio Ollama (ollama pull).",
    ollamaStart: "Instale o Ollama e baixe um modelo com ollama pull qwen3.5:9b.",
    qwen36Why: "O melhor em ferramentas. Acertou todas no teste do OpenDoo.",
    gemma26Why: "Rápido e o melhor em português.",
    gptOssWhy: "Rápido, mas mais fraco em português.",
    qwen35Why: "Cabe em placas de 8 GB.",
    gemma12Why: "Cabe em placas de 8 GB, bom em português.",
    fitsGpu: "Cabe na placa de vídeo",
    usesRam: "Usa a RAM também, mais lento",
    tooHeavy: "Pesado demais para este PC",
    context8: "8 mil",
    context16: "16 mil",
    context32: "32 mil",
    context64: "64 mil",
    precise: "Precisa",
    balanced: "Equilibrada",
    loose: "Solta",
  },
  es: {
    lmstudioRequires: "LM Studio con el servidor local encendido.",
    lmstudioHow: "OpenDoo habla con el servidor de LM Studio en esta computadora. Puedes descargar, cargar y descargar de memoria modelos desde aquí mismo.",
    lmstudioStart: "Abre LM Studio y enciende el servidor en la pestaña Developer, o ejecuta lms server start.",
    ollamaRequires: "Ollama instalado, con un modelo descargado.",
    ollamaHow: "OpenDoo usa la API de Ollama en esta computadora. Los modelos los descarga el propio Ollama (ollama pull).",
    ollamaStart: "Instala Ollama y descarga un modelo con ollama pull qwen3.5:9b.",
    qwen36Why: "El mejor con herramientas. Acertó todas en la prueba de OpenDoo.",
    gemma26Why: "Rápido y el mejor en portugués.",
    gptOssWhy: "Rápido, pero más flojo en portugués.",
    qwen35Why: "Cabe en tarjetas de 8 GB.",
    gemma12Why: "Cabe en tarjetas de 8 GB, bueno en portugués.",
    fitsGpu: "Cabe en la tarjeta de video",
    usesRam: "Usa también la RAM, más lento",
    tooHeavy: "Demasiado pesado para esta PC",
    context8: "8 mil",
    context16: "16 mil",
    context32: "32 mil",
    context64: "64 mil",
    precise: "Precisa",
    balanced: "Equilibrada",
    loose: "Suelta",
  },
});

type Key = keyof ReturnType<typeof t>;

/** Um rótulo que é lido no idioma de agora, para as listas de opções que as telas importam prontas. */
const option = (value: string, key: Key) => ({
  value,
  get label() {
    return t()[key];
  },
});

export interface LocalRuntime {
  id: LocalRuntimeId;
  name: string;
  defaultUrl: string;
  requires: string;
  how: string;
  /** Como ligar o servidor, quando o OpenDoo não encontra o programa. */
  start: string;
}

export const localRuntimes: LocalRuntime[] = [
  {
    id: "lmstudio",
    name: "LM Studio",
    defaultUrl: "http://127.0.0.1:1234",
    get requires() {
      return t().lmstudioRequires;
    },
    get how() {
      return t().lmstudioHow;
    },
    get start() {
      return t().lmstudioStart;
    },
  },
  {
    id: "ollama",
    name: "Ollama",
    defaultUrl: "http://127.0.0.1:11434",
    get requires() {
      return t().ollamaRequires;
    },
    get how() {
      return t().ollamaHow;
    },
    get start() {
      return t().ollamaStart;
    },
  },
];

export const localById = new Map(localRuntimes.map(r => [r.id, r]));

export interface RecommendedModel {
  /** Identificador no catálogo do LM Studio, usado para baixar. */
  download: string;
  /** Trecho do nome que indica que o modelo já está baixado (qualquer versão). */
  match: string;
  name: string;
  sizeGb: number;
  why: string;
}

/** Modelos indicados para o OpenDoo, do mais forte ao mais leve. Pesquisa de 08/11/2026. */
export const recommendedModels: RecommendedModel[] = [
  { download: "qwen/qwen3.6-35b-a3b", match: "qwen3.6-35b-a3b", name: "Qwen3.6 35B A3B", sizeGb: 20.4, get why() { return t().qwen36Why; } },
  { download: "google/gemma-4-26b-a4b-qat", match: "gemma-4-26b-a4b", name: "Gemma 4 26B A4B QAT", sizeGb: 15.6, get why() { return t().gemma26Why; } },
  { download: "openai/gpt-oss-20b", match: "gpt-oss-20b", name: "gpt-oss 20B", sizeGb: 12, get why() { return t().gptOssWhy; } },
  { download: "qwen/qwen3.5-9b", match: "qwen3.5-9b", name: "Qwen3.5 9B", sizeGb: 7, get why() { return t().qwen35Why; } },
  { download: "google/gemma-4-12b-qat", match: "gemma-4-12b", name: "Gemma 4 12B QAT", sizeGb: 7.4, get why() { return t().gemma12Why; } },
];

export type Fit = { tone: "success" | "warning" | "danger"; label: string };

const GB = 1024 ** 3;

/** Se um modelo deste tamanho roda bem aqui, pela memória de vídeo e pela RAM. */
export function fitFor(sizeBytes: number, vramBytes: number, ramBytes: number): Fit {
  const needs = sizeBytes + 1.5 * GB;
  if (vramBytes > 0 && needs <= vramBytes * 0.95) return { tone: "success", label: t().fitsGpu };
  if (needs <= vramBytes + ramBytes * 0.6) return { tone: "warning", label: t().usesRam };
  return { tone: "danger", label: t().tooHeavy };
}

export const contextOptions = [option("8192", "context8"), option("16384", "context16"), option("32768", "context32"), option("65536", "context64")];

export const temperatureOptions = [option("0.2", "precise"), option("0.6", "balanced"), option("1", "loose")];

export const turnOptions = [
  { value: "6", label: "6" },
  { value: "10", label: "10" },
  { value: "16", label: "16" },
];
