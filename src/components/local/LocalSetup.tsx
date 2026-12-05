import { useEffect, useReducer, useRef, useState } from "react";
import { Check, ChevronDown, Cpu, Download, FlaskConical, RefreshCw, Search } from "lucide-react";
import { downloadModel, downloadStatus, loadModel, unloadModel, type DownloadJob, type Hardware, type LocalModel } from "@/agent/bridge";
import { dismissRuntimeError, requestRuntimeOp, useRuntimeOp, type RuntimeOp } from "@/agent/localRuntime";
import { testTools } from "@/agent/runner";
import { useHardware, useLocalProbe, type ProbeState } from "@/agent/useLocal";
import { Alert } from "@/components/arc/alert/alert";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Progress } from "@/components/arc/progress/progress";
import { RadioCards } from "@/components/arc/radio-cards/radio-cards";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { Switch } from "@/components/arc/switch/switch";
import { TextShimmer } from "@/components/arc/text-shimmer/text-shimmer";
import { InfoTip, TitleWithInfo } from "@/components/InfoTip";
import type { LocalRuntimeId } from "@/data/connections";
import { contextOptions, fitFor, localById, localRuntimes, recommendedModels, temperatureOptions, turnOptions, type RecommendedModel } from "@/data/local";
import { formatGb, formatSize } from "@/lib/format";
import { locale, texts } from "@/i18n";
import { useStore } from "@/state/context";
import { isActive } from "@/state/runMachine";
import type { LocalConfig } from "@/state/types";
import page from "@/pages/page.module.css";
import styles from "./LocalSetup.module.css";
import { friendlyError } from "@/agent/errors";

const t = texts({
  en: {
    thousands: (n: string) => `${n}K`,
    title: "Local AI",
    titleInfo: "The model runs on your graphics card: nothing leaves the computer and there's no cost per use. Local models are weaker than cloud ones on long tasks, and only the ones that know how to use tools work well.",
    runtimeLabel: "Local AI program",
    downloaded: "Downloaded models",
    downloadedInfo: "OpenDoo loads the model into memory on its own when you run an action.",
    noModels: "No chat models downloaded yet. Download one of the picks below.",
    failed: "That didn't work",
    hideAdvanced: "Hide advanced options",
    showAdvanced: "Show advanced options",
    inUseWith: (name: string) => `In use with ${name}.`,
    inUsePick: "In use. Choose a model.",
    useLocal: "Use local AI",
    searching: (name: string) => `Looking for ${name}`,
    notFound: (name: string) => `Couldn't find ${name}`,
    searchAgain: "Look again",
    connectedAt: (name: string, root: string) => `${name} connected at ${root}`,
    models: (n: number) => (n === 1 ? "1 model" : `${n} models`),
    refreshLabel: "Refresh the model list",
    refresh: "Refresh",
    gpu: (name: string, vram: string) => `${name} with ${vram} of video memory`,
    noGpu: "No dedicated graphics card",
    ram: (total: string, free: string) => ` · ${total} of RAM (${free} free)`,
    aboutMemory: "About memory",
    memoryInfo: "The model needs to fit in video memory to be fast. Whatever doesn't fit goes to RAM and makes answers slower. The context also takes up memory.",
    usesTools: "Uses tools",
    noTools: "No tools",
    reasoning: "Reasoning",
    images: "Images",
    loaded: (context: string | null) => `Loaded${context ? `, ${context} context` : ""}`,
    onDisk: "On disk",
    busyChat: "A conversation is using the local AI right now",
    unload: "Unload",
    load: "Load",
    chosen: "Chosen",
    choose: "Choose",
    recommended: "Recommended for OpenDoo",
    recommendedInfo: "Models that know how to use tools and speak English. LM Studio does the download.",
    downloadFailed: "The download failed. Try again.",
    noJobId: "LM Studio didn't return a download ID.",
    downloading: (name: string) => `Downloading ${name}`,
    paused: (percent: number) => `Paused in LM Studio · ${percent}%`,
    done: "Downloaded",
    tryAgain: "Try again",
    download: (gb: string) => `Download ${gb} GB`,
    behavior: "Behavior",
    behaviorInfo: "Applies to all actions and to the chat while the local AI is in use.",
    think: "Think before answering",
    thinkOn: "Slower, sometimes more careful",
    thinkOff: "Off: much faster answers",
    aboutReasoning: "About reasoning",
    reasoningInfo: "For buttons with clear steps, no reasoning is usually enough: with Qwen3.6, Check my PC took 11 s instead of 58 s, with the same tools.",
    showReasoning: "Show the reasoning in the conversation",
    showReasoningDetail: "Shows up collapsed, above the answer",
    creativity: "Creativity",
    memory: "Conversation memory",
    memoryDetail: "How many tokens the model takes into account, when loading",
    aboutContext: "About conversation memory",
    contextInfo: "More memory lets the model read bigger tool results, but it takes up RAM. 16K is enough for OpenDoo's actions. Takes effect the next time the model is loaded.",
    turnLimit: "Turn limit per conversation",
    turnLimitDetail: "Each turn is one answer from the model",
    turnLimitLabel: "Turn limit",
    toolTest: "Tool test",
    toolTestInfo: "Sends a short question with a fake tool. If the model calls the tool, it can follow OpenDoo's buttons. Loads the model if needed.",
    test: (name: string | null | undefined) => (name ? `Test ${name}` : "Test the model"),
    passed: (seconds: string) => `Passed · ${seconds} s`,
    testFailed: "Didn't call the tool: it may get actions wrong",
    address: "Server address",
    addressDetail: "Only addresses on this computer (127.0.0.1 or localhost).",
    resetAddress: "Back to default",
  },
  "pt-BR": {
    thousands: (n: string) => `${n} mil`,
    title: "IA local",
    titleInfo: "O modelo roda na sua placa de vídeo: nada sai do computador e não há custo por uso. Modelos locais são mais fracos que os da nuvem em tarefas longas, e só funcionam bem os que sabem usar ferramentas.",
    runtimeLabel: "Programa de IA local",
    downloaded: "Modelos baixados",
    downloadedInfo: "O OpenDoo carrega o modelo na memória sozinho quando você roda uma ação.",
    noModels: "Nenhum modelo de conversa baixado ainda. Baixe um dos indicados abaixo.",
    failed: "Não deu certo",
    hideAdvanced: "Esconder opções avançadas",
    showAdvanced: "Mostrar opções avançadas",
    inUseWith: (name: string) => `Em uso com ${name}.`,
    inUsePick: "Em uso. Escolha um modelo.",
    useLocal: "Usar a IA local",
    searching: (name: string) => `Procurando o ${name}`,
    notFound: (name: string) => `Não encontrei o ${name}`,
    searchAgain: "Procurar de novo",
    connectedAt: (name: string, root: string) => `${name} conectado em ${root}`,
    models: (n: number) => (n === 1 ? "1 modelo" : `${n} modelos`),
    refreshLabel: "Atualizar a lista de modelos",
    refresh: "Atualizar",
    gpu: (name: string, vram: string) => `${name} com ${vram} de vídeo`,
    noGpu: "Sem placa de vídeo dedicada",
    ram: (total: string, free: string) => ` · ${total} de RAM (${free} livres)`,
    aboutMemory: "Sobre a memória",
    memoryInfo: "O tamanho do modelo precisa caber na memória de vídeo para ficar rápido. O que passar vai para a RAM e deixa as respostas mais lentas. O contexto também ocupa memória.",
    usesTools: "Usa ferramentas",
    noTools: "Sem ferramentas",
    reasoning: "Raciocínio",
    images: "Imagens",
    loaded: (context: string | null) => `Carregado${context ? `, contexto de ${context}` : ""}`,
    onDisk: "No disco",
    busyChat: "Há uma conversa usando a IA local agora",
    unload: "Descarregar",
    load: "Carregar",
    chosen: "Escolhido",
    choose: "Escolher",
    recommended: "Indicados para o OpenDoo",
    recommendedInfo: "Modelos que sabem usar ferramentas e falam português. O download é feito pelo LM Studio.",
    downloadFailed: "O download falhou. Tente de novo.",
    noJobId: "O LM Studio não devolveu um identificador de download.",
    downloading: (name: string) => `Baixando ${name}`,
    paused: (percent: number) => `Pausado no LM Studio · ${percent}%`,
    done: "Baixado",
    tryAgain: "Tentar de novo",
    download: (gb: string) => `Baixar ${gb} GB`,
    behavior: "Comportamento",
    behaviorInfo: "Valem para todas as ações e para o chat enquanto a IA local estiver em uso.",
    think: "Pensar antes de responder",
    thinkOn: "Mais lento, às vezes mais cuidadoso",
    thinkOff: "Desligado: respostas bem mais rápidas",
    aboutReasoning: "Sobre o raciocínio",
    reasoningInfo: "Para botões com passos claros, sem raciocínio costuma bastar: com o Qwen3.6, Analisar meu PC levou 11 s em vez de 58 s, com as mesmas ferramentas.",
    showReasoning: "Mostrar o raciocínio na conversa",
    showReasoningDetail: "Aparece recolhido, acima da resposta",
    creativity: "Criatividade",
    memory: "Memória da conversa",
    memoryDetail: "Quantos tokens o modelo considera, ao carregar",
    aboutContext: "Sobre a memória da conversa",
    contextInfo: "Mais memória deixa o modelo ler resultados maiores das ferramentas, mas ocupa RAM. 16 mil basta para as ações do OpenDoo. Muda na próxima vez que o modelo for carregado.",
    turnLimit: "Limite de voltas por conversa",
    turnLimitDetail: "Cada volta é uma resposta do modelo",
    turnLimitLabel: "Limite de voltas",
    toolTest: "Teste de ferramentas",
    toolTestInfo: "Manda uma pergunta curta com uma ferramenta falsa. Se o modelo chamar a ferramenta, ele consegue seguir os botões do OpenDoo. Carrega o modelo se precisar.",
    test: (name: string | null | undefined) => `Testar ${name ?? "o modelo"}`,
    passed: (seconds: string) => `Passou · ${seconds} s`,
    testFailed: "Não chamou a ferramenta: pode errar nas ações",
    address: "Endereço do servidor",
    addressDetail: "Só endereços deste computador (127.0.0.1 ou localhost).",
    resetAddress: "Voltar ao padrão",
  },
  es: {
    thousands: (n: string) => `${n} mil`,
    title: "IA local",
    titleInfo: "El modelo se ejecuta en tu tarjeta de video: nada sale de la computadora y no hay costo por uso. Los modelos locales son más débiles que los de la nube en tareas largas, y solo funcionan bien los que saben usar herramientas.",
    runtimeLabel: "Programa de IA local",
    downloaded: "Modelos descargados",
    downloadedInfo: "OpenDoo carga el modelo en la memoria por su cuenta cuando ejecutas una acción.",
    noModels: "Todavía no hay modelos de conversación descargados. Descarga uno de los recomendados abajo.",
    failed: "No funcionó",
    hideAdvanced: "Ocultar opciones avanzadas",
    showAdvanced: "Mostrar opciones avanzadas",
    inUseWith: (name: string) => `En uso con ${name}.`,
    inUsePick: "En uso. Elige un modelo.",
    useLocal: "Usar la IA local",
    searching: (name: string) => `Buscando ${name}`,
    notFound: (name: string) => `No encontré ${name}`,
    searchAgain: "Buscar de nuevo",
    connectedAt: (name: string, root: string) => `${name} conectado en ${root}`,
    models: (n: number) => (n === 1 ? "1 modelo" : `${n} modelos`),
    refreshLabel: "Actualizar la lista de modelos",
    refresh: "Actualizar",
    gpu: (name: string, vram: string) => `${name} con ${vram} de video`,
    noGpu: "Sin tarjeta de video dedicada",
    ram: (total: string, free: string) => ` · ${total} de RAM (${free} libres)`,
    aboutMemory: "Sobre la memoria",
    memoryInfo: "El modelo tiene que caber en la memoria de video para ser rápido. Lo que no cabe va a la RAM y hace que las respuestas sean más lentas. El contexto también ocupa memoria.",
    usesTools: "Usa herramientas",
    noTools: "Sin herramientas",
    reasoning: "Razonamiento",
    images: "Imágenes",
    loaded: (context: string | null) => `Cargado${context ? `, contexto de ${context}` : ""}`,
    onDisk: "En disco",
    busyChat: "Hay una conversación usando la IA local ahora",
    unload: "Liberar memoria",
    load: "Cargar",
    chosen: "Elegido",
    choose: "Elegir",
    recommended: "Recomendados para OpenDoo",
    recommendedInfo: "Modelos que saben usar herramientas y hablan español. LM Studio hace la descarga.",
    downloadFailed: "La descarga falló. Inténtalo de nuevo.",
    noJobId: "LM Studio no devolvió un identificador de descarga.",
    downloading: (name: string) => `Descargando ${name}`,
    paused: (percent: number) => `En pausa en LM Studio · ${percent}%`,
    done: "Descargado",
    tryAgain: "Intentar de nuevo",
    download: (gb: string) => `Descargar ${gb} GB`,
    behavior: "Comportamiento",
    behaviorInfo: "Se aplica a todas las acciones y al chat mientras la IA local esté en uso.",
    think: "Pensar antes de responder",
    thinkOn: "Más lento, a veces más cuidadoso",
    thinkOff: "Desactivado: respuestas mucho más rápidas",
    aboutReasoning: "Sobre el razonamiento",
    reasoningInfo: "Para botones con pasos claros, sin razonamiento suele bastar: con Qwen3.6, Analizar mi PC tardó 11 s en vez de 58 s, con las mismas herramientas.",
    showReasoning: "Mostrar el razonamiento en la conversación",
    showReasoningDetail: "Aparece contraído, arriba de la respuesta",
    creativity: "Creatividad",
    memory: "Memoria de la conversación",
    memoryDetail: "Cuántos tokens tiene en cuenta el modelo, al cargarse",
    aboutContext: "Sobre la memoria de la conversación",
    contextInfo: "Más memoria permite que el modelo lea resultados más grandes de las herramientas, pero ocupa RAM. 16 mil bastan para las acciones de OpenDoo. Cambia la próxima vez que se cargue el modelo.",
    turnLimit: "Límite de turnos por conversación",
    turnLimitDetail: "Cada turno es una respuesta del modelo",
    turnLimitLabel: "Límite de turnos",
    toolTest: "Prueba de herramientas",
    toolTestInfo: "Envía una pregunta corta con una herramienta falsa. Si el modelo llama a la herramienta, puede seguir los botones de OpenDoo. Carga el modelo si hace falta.",
    test: (name: string | null | undefined) => (name ? `Probar ${name}` : "Probar el modelo"),
    passed: (seconds: string) => `Pasó · ${seconds} s`,
    testFailed: "No llamó a la herramienta: puede fallar en las acciones",
    address: "Dirección del servidor",
    addressDetail: "Solo direcciones de esta computadora (127.0.0.1 o localhost).",
    resetAddress: "Restablecer",
  },
});

const formatContext = (n: number) => t().thousands(Math.round(n / 1024).toLocaleString(locale()));

function useLocal() {
  const { state, dispatch } = useStore();
  const local = state.connection.local;
  const update = (change: Partial<LocalConfig>) => dispatch({ type: "updateLocal", local: change });
  return { state, dispatch, local, update };
}

/** Configuração do modo IA local. O básico fica à mostra; o resto, em "Mostrar opções avançadas". */
export function LocalSetup({ onDone }: { onDone?: () => void }) {
  const { state, dispatch, local, update } = useLocal();
  const active = state.connection.mode === "local";
  const runtime = localById.get(local.runtime) ?? localRuntimes[0];
  const { state: found, refresh } = useLocalProbe(local.runtime, local.baseUrl);
  const hw = useHardware();
  // Carregar, descarregar e testar passam pela fila do app inteiro (localRuntime.ts), a mesma das execuções.
  const op = useRuntimeOp();
  const [advanced, setAdvanced] = useState(false);

  // Um erro antigo não fica esperando a pessoa voltar para esta tela.
  useEffect(() => dismissRuntimeError, []);

  const models = found.status === "ok" ? found.probe.models.filter(m => m.kind === "llm" || m.kind === "vlm") : [];
  const selected = models.find(m => m.id === local.model);
  // Descarregar o modelo no meio de uma execução derrubaria a resposta que está sendo gerada.
  const inUse = state.runs.some(r => r.engine === "local" && isActive(r.status));

  const vram = hw?.gpus[0]?.vramBytes ?? 0;
  const ram = hw?.ramTotal ?? 0;

  const choose = (m: LocalModel) => update({ model: m.id, modelName: m.name });

  const s = t();

  const perform = (kind: "load" | "unload" | "test", model: string, task: () => Promise<unknown>) => requestRuntimeOp(kind, model, task).finally(() => void refresh());

  return (
    <div className={styles.panel}>
      <TitleWithInfo
        as="h3"
        className={styles.title}
        title={s.title}
        info={s.titleInfo}
      />

      <RadioCards
        aria-label={s.runtimeLabel}
        layout="list"
        value={local.runtime}
        onValueChange={v => {
          const next = localById.get(v as LocalRuntimeId)!;
          update({ runtime: next.id, baseUrl: next.defaultUrl });
        }}
        options={localRuntimes.map(r => ({ value: r.id, label: r.name, description: r.requires }))}
      />

      <ConnectionStatus runtimeName={runtime.name} start={runtime.start} state={found} onRetry={() => void refresh()} />

      {found.status === "ok" && (
        <section className={styles.block} aria-labelledby="local-models">
          <TitleWithInfo
            as="h4"
            id="local-models"
            className={styles.subtitle}
            title={s.downloaded}
            info={s.downloadedInfo}
          />
          {models.length ? (
            <div className={page.group}>
              {models.map(m => (
                <ModelRow
                  key={m.id}
                  model={m}
                  selected={m.id === local.model}
                  vram={vram}
                  ram={ram}
                  advanced={advanced}
                  op={op}
                  inUse={inUse}
                  onChoose={() => choose(m)}
                  onLoad={() => void perform("load", m.id, () => loadModel(local.runtime, local.baseUrl, m.id, local.contextLength))}
                  onUnload={() => void perform("unload", m.id, () => unloadModel(local.runtime, local.baseUrl, m.instanceId ?? m.id))}
                />
              ))}
            </div>
          ) : (
            <p className={page.sectionHint}>{s.noModels}</p>
          )}
          {op.status === "idle" && op.error && (
            <Alert tone="danger" title={s.failed}>
              {op.error}
            </Alert>
          )}
        </section>
      )}

      {found.status === "ok" && local.runtime === "lmstudio" && (
        <Recommended key={local.baseUrl} downloaded={models} vram={vram} ram={ram} baseUrl={local.baseUrl} onFinished={() => void refresh()} />
      )}

      <button type="button" className={styles.advancedToggle} aria-expanded={advanced} onClick={() => setAdvanced(v => !v)}>
        {advanced ? s.hideAdvanced : s.showAdvanced}
        <ChevronDown size={16} strokeWidth={1.75} className={styles.chevron} data-open={advanced} aria-hidden="true" />
      </button>

      {advanced && (
        <div className={styles.advanced}>
          {hw && <HardwareLine hw={hw} />}
          {found.status === "ok" && <LocalBehavior />}
          {found.status === "ok" && selected && (
            <ToolTest
              key={selected.id}
              op={op}
              onRun={() =>
                void perform("test", selected.id, async () => {
                  const out = await testTools(local);
                  update({ toolCheck: { model: selected.id, ok: out.ok, ms: out.ms, at: Date.now() } });
                })
              }
            />
          )}
          <AdvancedAddress key={local.runtime} value={local.baseUrl} defaultUrl={runtime.defaultUrl} onSave={baseUrl => update({ baseUrl })} />
        </div>
      )}

      <div className={styles.actions}>
        {active ? (
          <p className={styles.activeNote}>
            <Check size={16} strokeWidth={2} aria-hidden="true" />
            {selected ? s.inUseWith(selected.name) : s.inUsePick}
          </p>
        ) : (
          <Button
            disabled={!selected}
            onClick={() => {
              dispatch({ type: "activateMode", mode: "local" });
              onDone?.();
            }}
          >
            {s.useLocal}
          </Button>
        )}
      </div>
    </div>
  );
}

function ConnectionStatus({ runtimeName, start, state, onRetry }: { runtimeName: string; start: string; state: ProbeState; onRetry: () => void }) {
  const s = t();
  if (state.status === "loading") {
    return <TextShimmer className={styles.status}>{s.searching(runtimeName)}</TextShimmer>;
  }
  if (state.status === "error") {
    return (
      <div className={styles.block}>
        <Alert tone="warning" title={s.notFound(runtimeName)}>
          {start}
        </Alert>
        <p className={styles.hint}>{state.error}</p>
        <div className={styles.actions}>
          <Button variant="secondary" onClick={onRetry}>
            <Search size={16} strokeWidth={1.75} aria-hidden="true" />
            {s.searchAgain}
          </Button>
        </div>
      </div>
    );
  }
  const count = state.probe.models.filter(m => m.kind === "llm" || m.kind === "vlm").length;
  return (
    <div className={styles.statusRow}>
      <p className={styles.activeNote}>
        <Check size={16} strokeWidth={2} aria-hidden="true" />
        {s.connectedAt(runtimeName, state.probe.root.replace(/^https?:\/\//, ""))}
      </p>
      <span className={styles.hint}>{s.models(count)}</span>
      <Button variant="ghost" size="sm" onClick={onRetry} aria-label={s.refreshLabel}>
        <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
        {s.refresh}
      </Button>
    </div>
  );
}

function HardwareLine({ hw }: { hw: Hardware }) {
  const gpu = hw.gpus[0];
  const s = t();
  return (
    <p className={styles.hardware}>
      <Cpu size={16} strokeWidth={1.75} aria-hidden="true" />
      <span>
        {gpu ? s.gpu(gpu.name, formatGb(gpu.vramBytes)) : s.noGpu}
        {s.ram(formatGb(hw.ramTotal), formatGb(hw.ramAvailable))}
      </span>
      <InfoTip label={s.aboutMemory}>{s.memoryInfo}</InfoTip>
    </p>
  );
}

function ModelRow({
  model,
  selected,
  vram,
  ram,
  advanced,
  op,
  inUse,
  onChoose,
  onLoad,
  onUnload,
}: {
  model: LocalModel;
  selected: boolean;
  vram: number;
  ram: number;
  advanced: boolean;
  op: RuntimeOp;
  inUse: boolean;
  onChoose: () => void;
  onLoad: () => void;
  onUnload: () => void;
}) {
  const fit = model.sizeBytes && vram ? fitFor(model.sizeBytes, vram, ram) : null;
  const meta = [model.params, model.quantization, model.sizeBytes ? formatSize(model.sizeBytes) : null].filter(Boolean).join(" · ");
  const busy = op.status === "busy";
  const doing = busy && op.model === model.id ? op.kind : null;
  const s = t();
  return (
    <div className={`${page.row} ${styles.modelRow}`} data-selected={selected || undefined}>
      <div className={page.rowMain}>
        <span className={page.rowTitle}>{model.name}</span>
        {meta && <span className={page.rowDetail}>{meta}</span>}
        <div className={styles.badges}>
          {model.tools === true && (
            <Badge size="sm" tone="success">
              {s.usesTools}
            </Badge>
          )}
          {model.tools === false && (
            <Badge size="sm" tone="warning">
              {s.noTools}
            </Badge>
          )}
          {fit && (
            <Badge size="sm" tone={fit.tone} dot>
              {fit.label}
            </Badge>
          )}
          {advanced && model.reasoning && <Badge size="sm">{s.reasoning}</Badge>}
          {advanced && model.vision && <Badge size="sm">{s.images}</Badge>}
          {advanced && (
            <span className={styles.loadState}>{model.loaded ? s.loaded(model.loadedContext ? formatContext(model.loadedContext) : null) : s.onDisk}</span>
          )}
        </div>
      </div>
      <div className={page.rowActions}>
        {advanced &&
          (model.loaded ? (
            <Button variant="ghost" size="sm" loading={doing === "unload"} disabled={busy || inUse} title={inUse ? s.busyChat : undefined} onClick={onUnload}>
              {s.unload}
            </Button>
          ) : (
            <Button variant="ghost" size="sm" loading={doing === "load"} disabled={busy} onClick={onLoad}>
              {s.load}
            </Button>
          ))}
        {selected ? (
          <Badge tone="info" icon={<Check size={12} strokeWidth={2} />}>
            {s.chosen}
          </Badge>
        ) : (
          <Button variant="secondary" size="sm" onClick={onChoose}>
            {s.choose}
          </Button>
        )}
      </div>
    </div>
  );
}

function Recommended({ downloaded, vram, ram, baseUrl, onFinished }: { downloaded: LocalModel[]; vram: number; ram: number; baseUrl: string; onFinished: () => void }) {
  const missing = recommendedModels.filter(r => !downloaded.some(m => m.id.toLowerCase().includes(r.match)));
  if (!missing.length) return null;
  const s = t();
  return (
    <section className={styles.block} aria-labelledby="local-recommended">
      <TitleWithInfo
        as="h4"
        id="local-recommended"
        className={styles.subtitle}
        title={s.recommended}
        info={s.recommendedInfo}
      />
      <div className={page.group}>
        {missing.map(r => (
          <RecommendedRow key={r.download} model={r} vram={vram} ram={ram} baseUrl={baseUrl} onFinished={onFinished} />
        ))}
      </div>
    </section>
  );
}

/** O download de um modelo, como máquina de estados: só um estado por vez e transições num lugar só. */
type DownloadState =
  | { status: "idle"; error?: string }
  | { status: "starting" }
  | { status: "downloading"; jobId: string; job: DownloadJob }
  | { status: "paused"; jobId: string; job: DownloadJob }
  | { status: "done" }
  | { status: "failed"; error: string };

type DownloadEvent = { type: "start" } | { type: "job"; job: DownloadJob } | { type: "error"; error: string };

function downloadReducer(state: DownloadState, event: DownloadEvent): DownloadState {
  switch (event.type) {
    case "start":
      return state.status === "idle" || state.status === "failed" ? { status: "starting" } : state;
    case "error":
      return state.status === "done" ? state : { status: "failed", error: event.error };
    case "job": {
      if (state.status === "done" || state.status === "idle" || state.status === "failed") return state;
      const { job } = event;
      if (job.status === "completed" || job.status === "already_downloaded") return { status: "done" };
      if (job.status === "failed") return { status: "failed", error: t().downloadFailed };
      const jobId = job.job_id ?? ("jobId" in state ? state.jobId : undefined);
      if (!jobId) return { status: "failed", error: t().noJobId };
      return job.status === "paused" ? { status: "paused", jobId, job } : { status: "downloading", jobId, job };
    }
  }
}

function RecommendedRow({ model, vram, ram, baseUrl, onFinished }: { model: RecommendedModel; vram: number; ram: number; baseUrl: string; onFinished: () => void }) {
  const [state, send] = useReducer(downloadReducer, { status: "idle" });
  const fit = vram ? fitFor(model.sizeGb * 1e9, vram, ram) : null;
  const jobId = state.status === "downloading" || state.status === "paused" ? state.jobId : null;

  // Um único laço de consulta por download. Para quando a linha sai da tela, quando termina ou falha.
  useEffect(() => {
    if (!jobId) return;
    let stopped = false;
    let inFlight = false;
    const timer = window.setInterval(async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const job = await downloadStatus(baseUrl, jobId);
        if (!stopped) send({ type: "job", job });
      } catch (e) {
        if (!stopped) send({ type: "error", error: friendlyError(e) });
      } finally {
        inFlight = false;
      }
    }, 1000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [jobId, baseUrl]);

  // Avisa a lista uma vez só, na passagem para "baixado".
  const done = state.status === "done";
  const notified = useRef(false);
  useEffect(() => {
    if (!done || notified.current) return;
    notified.current = true;
    onFinished();
  }, [done, onFinished]);

  const start = async () => {
    send({ type: "start" });
    try {
      send({ type: "job", job: await downloadModel(baseUrl, model.download) });
    } catch (e) {
      send({ type: "error", error: friendlyError(e) });
    }
  };

  const job = "job" in state ? state.job : null;
  const percent = job?.total_size_bytes ? Math.round(((job.downloaded_bytes ?? 0) / job.total_size_bytes) * 100) : 0;
  const s = t();

  return (
    <div className={page.row}>
      <div className={page.rowMain}>
        <span className={page.rowTitle}>{model.name}</span>
        <span className={page.rowDetail}>{model.why}</span>
        {fit && (
          <div className={styles.badges}>
            <Badge size="sm" tone={fit.tone} dot>
              {fit.label}
            </Badge>
          </div>
        )}
        {(state.status === "downloading" || state.status === "paused") && (
          <div className={styles.download}>
            <Progress value={percent} max={100} aria-label={s.downloading(model.name)} />
            <span className={styles.hint}>
              {state.status === "paused" ? s.paused(percent) : `${percent}%`}
              {state.status === "downloading" && job?.bytes_per_second ? ` · ${Math.round(job.bytes_per_second / 1e6)} MB/s` : ""}
            </span>
          </div>
        )}
        {state.status === "failed" && <span className={styles.errorText}>{state.error}</span>}
      </div>
      <div className={page.rowActions}>
        {done ? (
          <Badge tone="success" icon={<Check size={12} strokeWidth={2} />}>
            {s.done}
          </Badge>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            loading={state.status === "starting"}
            disabled={state.status === "downloading" || state.status === "paused"}
            onClick={() => void start()}
          >
            <Download size={14} strokeWidth={1.75} aria-hidden="true" />
            {state.status === "failed" ? s.tryAgain : s.download(model.sizeGb.toLocaleString(locale()))}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Como o modelo se comporta. Fica nas opções avançadas. */
export function LocalBehavior() {
  const { local, update } = useLocal();
  const s = t();
  return (
    <section className={styles.block} aria-labelledby="local-behavior">
      <TitleWithInfo as="h4" id="local-behavior" className={styles.subtitle} title={s.behavior} info={s.behaviorInfo} />
      <div className={page.group}>
        <div className={page.row}>
          <div className={page.rowMain}>
            <span className={page.rowTitle}>{s.think}</span>
            <span className={page.rowDetail}>{local.reasoning ? s.thinkOn : s.thinkOff}</span>
          </div>
          <InfoTip label={s.aboutReasoning}>{s.reasoningInfo}</InfoTip>
          <Switch checked={local.reasoning} onCheckedChange={reasoning => update({ reasoning })} aria-label={s.think} />
        </div>
        <div className={page.row}>
          <div className={page.rowMain}>
            <span className={page.rowTitle}>{s.showReasoning}</span>
            <span className={page.rowDetail}>{s.showReasoningDetail}</span>
          </div>
          <Switch checked={local.showReasoning} onCheckedChange={showReasoning => update({ showReasoning })} aria-label={s.showReasoning} />
        </div>
        <div className={`${page.row} ${styles.controlRow}`}>
          <div className={page.rowMain}>
            <span className={page.rowTitle}>{s.creativity}</span>
          </div>
          <SegmentedControl label={s.creativity} options={temperatureOptions} value={String(local.temperature)} onValueChange={v => update({ temperature: Number(v) })} />
        </div>
        <div className={`${page.row} ${styles.controlRow}`}>
          <div className={page.rowMain}>
            <span className={page.rowTitle}>{s.memory}</span>
            <span className={page.rowDetail}>{s.memoryDetail}</span>
          </div>
          <InfoTip label={s.aboutContext}>{s.contextInfo}</InfoTip>
          <SegmentedControl label={s.memory} options={contextOptions} value={String(local.contextLength)} onValueChange={v => update({ contextLength: Number(v) })} />
        </div>
        <div className={`${page.row} ${styles.controlRow}`}>
          <div className={page.rowMain}>
            <span className={page.rowTitle}>{s.turnLimit}</span>
            <span className={page.rowDetail}>{s.turnLimitDetail}</span>
          </div>
          <SegmentedControl label={s.turnLimitLabel} options={turnOptions} value={String(local.maxTurns)} onValueChange={v => update({ maxTurns: Number(v) })} />
        </div>
      </div>
    </section>
  );
}

/** O resultado vive aqui só até trocar de modelo: o componente recebe `key` com o id do modelo. */
function ToolTest({ op, onRun }: { op: RuntimeOp; onRun: () => void }) {
  const { local } = useLocal();
  // O reducer já descarta o resultado quando o modelo muda (patchLocal), então o que está aqui é do modelo atual.
  const check = local.toolCheck;
  const busy = op.status === "busy";
  const testing = busy && op.kind === "test";
  const s = t();

  return (
    <section className={styles.block} aria-labelledby="local-test">
      <TitleWithInfo
        as="h4"
        id="local-test"
        className={styles.subtitle}
        title={s.toolTest}
        info={s.toolTestInfo}
      />
      <div className={styles.actions}>
        <Button variant="secondary" loading={testing} disabled={busy && !testing} onClick={onRun}>
          <FlaskConical size={16} strokeWidth={1.75} aria-hidden="true" />
          {s.test(local.modelName)}
        </Button>
        {check && !testing && (
          <Badge tone={check.ok ? "success" : "danger"} dot>
            {check.ok ? s.passed((check.ms / 1000).toLocaleString(locale(), { maximumFractionDigits: 1 })) : s.testFailed}
          </Badge>
        )}
      </div>
    </section>
  );
}

/** Recebe `key` com o runtime: trocar de programa recomeça o rascunho em vez de salvar o endereço do anterior. */
function AdvancedAddress({ value, defaultUrl, onSave }: { value: string; defaultUrl: string; onSave: (url: string) => void }) {
  const [draft, setDraft] = useState(value);
  const save = () => {
    const next = draft.trim();
    if (next && next !== value) onSave(next);
  };
  const s = t();
  return (
    <div className={styles.address}>
      <Input
        label={s.address}
        description={s.addressDetail}
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={e => e.key === "Enter" && save()}
      />
      {value !== defaultUrl && (
        <button
          type="button"
          className={styles.linkButton}
          onClick={() => {
            setDraft(defaultUrl);
            onSave(defaultUrl);
          }}
        >
          {s.resetAddress}
        </button>
      )}
    </div>
  );
}
