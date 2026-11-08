import type { LocalRuntimeId } from "./connections";

export interface LocalRuntime {
  id: LocalRuntimeId;
  name: string;
  defaultUrl: string;
  requires: string;
  how: string;
  /** Como ligar o servidor, quando o Doable não encontra o programa. */
  start: string;
  /** Modelos mostrados na detecção simulada do navegador. */
  sampleModels: string[];
}

export const localRuntimes: LocalRuntime[] = [
  {
    id: "lmstudio",
    name: "LM Studio",
    defaultUrl: "http://127.0.0.1:1234",
    requires: "LM Studio com o servidor local ligado.",
    how: "O Doable fala com o servidor do LM Studio neste computador. Dá para baixar, carregar e descarregar modelos daqui mesmo.",
    start: "Abra o LM Studio e ligue o servidor na aba Developer, ou rode lms server start.",
    sampleModels: ["qwen3.6-35b-a3b", "google/gemma-4-26b-a4b-qat", "openai/gpt-oss-20b"],
  },
  {
    id: "ollama",
    name: "Ollama",
    defaultUrl: "http://127.0.0.1:11434",
    requires: "Ollama instalado, com um modelo baixado.",
    how: "O Doable usa a API do Ollama neste computador. Os modelos são baixados pelo próprio Ollama (ollama pull).",
    start: "Instale o Ollama e baixe um modelo com ollama pull qwen3.5:9b.",
    sampleModels: ["qwen3.6:35b-a3b", "gemma4:26b-a4b-it-qat", "gpt-oss:20b", "qwen3.5:9b"],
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

/** Modelos indicados para o Doable, do mais forte ao mais leve. Pesquisa de 08/11/2026 (docs/05-ia-local.md). */
export const recommendedModels: RecommendedModel[] = [
  { download: "qwen/qwen3.6-35b-a3b", match: "qwen3.6-35b-a3b", name: "Qwen3.6 35B A3B", sizeGb: 20.4, why: "O melhor em ferramentas. Acertou todas no teste do Doable." },
  { download: "google/gemma-4-26b-a4b-qat", match: "gemma-4-26b-a4b", name: "Gemma 4 26B A4B QAT", sizeGb: 15.6, why: "Rápido e o melhor em português." },
  { download: "openai/gpt-oss-20b", match: "gpt-oss-20b", name: "gpt-oss 20B", sizeGb: 12, why: "Rápido, mas mais fraco em português." },
  { download: "qwen/qwen3.5-9b", match: "qwen3.5-9b", name: "Qwen3.5 9B", sizeGb: 7, why: "Cabe em placas de 8 GB." },
  { download: "google/gemma-4-12b-qat", match: "gemma-4-12b", name: "Gemma 4 12B QAT", sizeGb: 7.4, why: "Cabe em placas de 8 GB, bom em português." },
];

export type Fit = { tone: "success" | "warning" | "danger"; label: string };

const GB = 1024 ** 3;

/** Se um modelo deste tamanho roda bem aqui, pela memória de vídeo e pela RAM. */
export function fitFor(sizeBytes: number, vramBytes: number, ramBytes: number): Fit {
  const needs = sizeBytes + 1.5 * GB;
  if (vramBytes > 0 && needs <= vramBytes * 0.95) return { tone: "success", label: "Cabe na placa de vídeo" };
  if (needs <= vramBytes + ramBytes * 0.6) return { tone: "warning", label: "Usa a RAM também, mais lento" };
  return { tone: "danger", label: "Pesado demais para este PC" };
}

export const contextOptions = [
  { value: "8192", label: "8 mil" },
  { value: "16384", label: "16 mil" },
  { value: "32768", label: "32 mil" },
  { value: "65536", label: "64 mil" },
];

export const temperatureOptions = [
  { value: "0.2", label: "Precisa" },
  { value: "0.6", label: "Equilibrada" },
  { value: "1", label: "Solta" },
];

export const turnOptions = [
  { value: "6", label: "6" },
  { value: "10", label: "10" },
  { value: "16", label: "16" },
];
