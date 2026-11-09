import { useEffect, useReducer, useRef, useState } from "react";
import { Check, ChevronDown, Cpu, Download, FlaskConical, RefreshCw, Search } from "lucide-react";
import { desktop, downloadModel, downloadStatus, errorText, loadModel, unloadModel, type DownloadJob, type Hardware, type LocalModel } from "@/agent/bridge";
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
import { Select } from "@/components/arc/select/select";
import { Switch } from "@/components/arc/switch/switch";
import { TextShimmer } from "@/components/arc/text-shimmer/text-shimmer";
import { InfoTip, TitleWithInfo } from "@/components/InfoTip";
import type { LocalRuntimeId } from "@/data/connections";
import { contextOptions, fitFor, localById, localRuntimes, recommendedModels, temperatureOptions, turnOptions, type RecommendedModel } from "@/data/local";
import { formatGb, formatSize } from "@/lib/format";
import { useFakeAsync } from "@/lib/useFakeAsync";
import { useStore } from "@/state/context";
import { isActive } from "@/state/runMachine";
import type { LocalConfig } from "@/state/types";
import page from "@/pages/page.module.css";
import styles from "./LocalSetup.module.css";

const formatContext = (n: number) => `${Math.round(n / 1024).toLocaleString("pt-BR")} mil`;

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

  if (!desktop) return <BrowserLocalSetup onDone={onDone} />;

  const vram = hw?.gpus[0]?.vramBytes ?? 0;
  const ram = hw?.ramTotal ?? 0;

  const choose = (m: LocalModel) => update({ model: m.id, modelName: m.name });

  const perform = (kind: "load" | "unload" | "test", model: string, task: () => Promise<unknown>) => requestRuntimeOp(kind, model, task).finally(() => void refresh());

  return (
    <div className={styles.panel}>
      <TitleWithInfo
        as="h3"
        className={styles.title}
        title="IA local"
        info="O modelo roda na sua placa de vídeo: nada sai do computador e não há custo por uso. Modelos locais são mais fracos que os da nuvem em tarefas longas, e só funcionam bem os que sabem usar ferramentas."
      />

      <RadioCards
        aria-label="Programa de IA local"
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
            title="Modelos baixados"
            info="Escolha o modelo que vai rodar as ações. O Doable carrega o modelo na memória sozinho quando você roda uma ação."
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
            <p className={page.sectionHint}>Nenhum modelo de conversa baixado ainda. Baixe um dos indicados abaixo.</p>
          )}
          {op.status === "idle" && op.error && (
            <Alert tone="danger" title="Não deu certo">
              {op.error}
            </Alert>
          )}
        </section>
      )}

      {found.status === "ok" && local.runtime === "lmstudio" && (
        <Recommended key={local.baseUrl} downloaded={models} vram={vram} ram={ram} baseUrl={local.baseUrl} onFinished={() => void refresh()} />
      )}

      <button type="button" className={styles.advancedToggle} aria-expanded={advanced} onClick={() => setAdvanced(v => !v)}>
        {advanced ? "Esconder opções avançadas" : "Mostrar opções avançadas"}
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
            {selected ? `Em uso com ${selected.name}.` : "Em uso. Escolha um modelo."}
          </p>
        ) : (
          <Button
            disabled={!selected}
            onClick={() => {
              dispatch({ type: "activateMode", mode: "local" });
              onDone?.();
            }}
          >
            Usar a IA local
          </Button>
        )}
      </div>
    </div>
  );
}

function ConnectionStatus({ runtimeName, start, state, onRetry }: { runtimeName: string; start: string; state: ProbeState; onRetry: () => void }) {
  if (state.status === "loading") {
    return <TextShimmer className={styles.status}>{`Procurando o ${runtimeName}`}</TextShimmer>;
  }
  if (state.status === "error") {
    return (
      <div className={styles.block}>
        <Alert tone="warning" title={`Não encontrei o ${runtimeName}`}>
          {start}
        </Alert>
        <p className={styles.hint}>{state.error}</p>
        <div className={styles.actions}>
          <Button variant="secondary" onClick={onRetry}>
            <Search size={16} strokeWidth={1.75} aria-hidden="true" />
            Procurar de novo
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
        {`${runtimeName} conectado em ${state.probe.root.replace(/^https?:\/\//, "")}`}
      </p>
      <span className={styles.hint}>{count === 1 ? "1 modelo" : `${count} modelos`}</span>
      <Button variant="ghost" size="sm" onClick={onRetry} aria-label="Atualizar a lista de modelos">
        <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
        Atualizar
      </Button>
    </div>
  );
}

function HardwareLine({ hw }: { hw: Hardware }) {
  const gpu = hw.gpus[0];
  return (
    <p className={styles.hardware}>
      <Cpu size={16} strokeWidth={1.75} aria-hidden="true" />
      <span>
        {gpu ? `${gpu.name} com ${formatGb(gpu.vramBytes)} de vídeo` : "Sem placa de vídeo dedicada"}
        {` · ${formatGb(hw.ramTotal)} de RAM (${formatGb(hw.ramAvailable)} livres)`}
      </span>
      <InfoTip label="Sobre a memória">
        O tamanho do modelo precisa caber na memória de vídeo para ficar rápido. O que passar vai para a RAM e deixa as respostas mais lentas. O contexto também ocupa
        memória.
      </InfoTip>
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
  return (
    <div className={`${page.row} ${styles.modelRow}`} data-selected={selected || undefined}>
      <div className={page.rowMain}>
        <span className={page.rowTitle}>{model.name}</span>
        {meta && <span className={page.rowDetail}>{meta}</span>}
        <div className={styles.badges}>
          {model.tools === true && (
            <Badge size="sm" tone="success">
              Usa ferramentas
            </Badge>
          )}
          {model.tools === false && (
            <Badge size="sm" tone="warning">
              Sem ferramentas
            </Badge>
          )}
          {fit && (
            <Badge size="sm" tone={fit.tone} dot>
              {fit.label}
            </Badge>
          )}
          {advanced && model.reasoning && <Badge size="sm">Raciocínio</Badge>}
          {advanced && model.vision && <Badge size="sm">Imagens</Badge>}
          {advanced && (
            <span className={styles.loadState}>{model.loaded ? `Carregado${model.loadedContext ? `, contexto de ${formatContext(model.loadedContext)}` : ""}` : "No disco"}</span>
          )}
        </div>
      </div>
      <div className={page.rowActions}>
        {advanced &&
          (model.loaded ? (
            <Button variant="ghost" size="sm" loading={doing === "unload"} disabled={busy || inUse} title={inUse ? "Há uma execução usando a IA local agora" : undefined} onClick={onUnload}>
              Descarregar
            </Button>
          ) : (
            <Button variant="ghost" size="sm" loading={doing === "load"} disabled={busy} onClick={onLoad}>
              Carregar
            </Button>
          ))}
        {selected ? (
          <Badge tone="info" icon={<Check size={12} strokeWidth={2} />}>
            Escolhido
          </Badge>
        ) : (
          <Button variant="secondary" size="sm" onClick={onChoose}>
            Escolher
          </Button>
        )}
      </div>
    </div>
  );
}

function Recommended({ downloaded, vram, ram, baseUrl, onFinished }: { downloaded: LocalModel[]; vram: number; ram: number; baseUrl: string; onFinished: () => void }) {
  const missing = recommendedModels.filter(r => !downloaded.some(m => m.id.toLowerCase().includes(r.match)));
  if (!missing.length) return null;
  return (
    <section className={styles.block} aria-labelledby="local-recommended">
      <TitleWithInfo
        as="h4"
        id="local-recommended"
        className={styles.subtitle}
        title="Indicados para o Doable"
        info="Modelos que sabem usar ferramentas e falam português, testados ou pesquisados em novembro de 2026. O download é feito pelo LM Studio."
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
      if (job.status === "failed") return { status: "failed", error: "O download falhou. Tente de novo." };
      const jobId = job.job_id ?? ("jobId" in state ? state.jobId : undefined);
      if (!jobId) return { status: "failed", error: "O LM Studio não devolveu um identificador de download." };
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
        if (!stopped) send({ type: "error", error: errorText(e) });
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
      send({ type: "error", error: errorText(e) });
    }
  };

  const job = "job" in state ? state.job : null;
  const percent = job?.total_size_bytes ? Math.round(((job.downloaded_bytes ?? 0) / job.total_size_bytes) * 100) : 0;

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
            <Progress value={percent} max={100} aria-label={`Baixando ${model.name}`} />
            <span className={styles.hint}>
              {state.status === "paused" ? `Pausado no LM Studio · ${percent}%` : `${percent}%`}
              {state.status === "downloading" && job?.bytes_per_second ? ` · ${Math.round(job.bytes_per_second / 1e6)} MB/s` : ""}
            </span>
          </div>
        )}
        {state.status === "failed" && <span className={styles.errorText}>{state.error}</span>}
      </div>
      <div className={page.rowActions}>
        {done ? (
          <Badge tone="success" icon={<Check size={12} strokeWidth={2} />}>
            Baixado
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
            {state.status === "failed" ? "Tentar de novo" : `Baixar ${model.sizeGb.toLocaleString("pt-BR")} GB`}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Como o modelo se comporta. Fica nas opções avançadas. */
export function LocalBehavior() {
  const { local, update } = useLocal();
  return (
    <section className={styles.block} aria-labelledby="local-behavior">
      <TitleWithInfo as="h4" id="local-behavior" className={styles.subtitle} title="Comportamento" info="Valem para todas as ações e para o chat enquanto a IA local estiver em uso." />
      <div className={page.group}>
        <div className={page.row}>
          <div className={page.rowMain}>
            <span className={page.rowTitle}>Pensar antes de responder</span>
            <span className={page.rowDetail}>{local.reasoning ? "Mais lento, às vezes mais cuidadoso" : "Desligado: respostas bem mais rápidas"}</span>
          </div>
          <InfoTip label="Sobre o raciocínio">
            No teste do Doable com o Qwen3.6, a ação Analisar meu PC levou 58 s com raciocínio e 11 s sem, chamando as mesmas ferramentas. Para botões com passos claros, sem
            raciocínio costuma bastar.
          </InfoTip>
          <Switch checked={local.reasoning} onCheckedChange={reasoning => update({ reasoning })} aria-label="Pensar antes de responder" />
        </div>
        <div className={page.row}>
          <div className={page.rowMain}>
            <span className={page.rowTitle}>Mostrar o raciocínio na conversa</span>
            <span className={page.rowDetail}>Aparece recolhido, acima da resposta</span>
          </div>
          <Switch checked={local.showReasoning} onCheckedChange={showReasoning => update({ showReasoning })} aria-label="Mostrar o raciocínio na conversa" />
        </div>
        <div className={`${page.row} ${styles.controlRow}`}>
          <div className={page.rowMain}>
            <span className={page.rowTitle}>Criatividade</span>
          </div>
          <SegmentedControl label="Criatividade" options={temperatureOptions} value={String(local.temperature)} onValueChange={v => update({ temperature: Number(v) })} />
        </div>
        <div className={`${page.row} ${styles.controlRow}`}>
          <div className={page.rowMain}>
            <span className={page.rowTitle}>Memória da conversa</span>
            <span className={page.rowDetail}>Quantos tokens o modelo considera, ao carregar</span>
          </div>
          <InfoTip label="Sobre a memória da conversa">
            Mais memória deixa o modelo ler resultados maiores das ferramentas, mas ocupa RAM. 16 mil basta para as ações do Doable. Muda na próxima vez que o modelo for
            carregado.
          </InfoTip>
          <SegmentedControl label="Memória da conversa" options={contextOptions} value={String(local.contextLength)} onValueChange={v => update({ contextLength: Number(v) })} />
        </div>
        <div className={`${page.row} ${styles.controlRow}`}>
          <div className={page.rowMain}>
            <span className={page.rowTitle}>Limite de voltas por execução</span>
            <span className={page.rowDetail}>Cada volta é uma resposta do modelo</span>
          </div>
          <SegmentedControl label="Limite de voltas" options={turnOptions} value={String(local.maxTurns)} onValueChange={v => update({ maxTurns: Number(v) })} />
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

  return (
    <section className={styles.block} aria-labelledby="local-test">
      <TitleWithInfo
        as="h4"
        id="local-test"
        className={styles.subtitle}
        title="Teste de ferramentas"
        info="Manda uma pergunta curta com uma ferramenta falsa. Se o modelo chamar a ferramenta, ele consegue seguir os botões do Doable. Carrega o modelo se precisar."
      />
      <div className={styles.actions}>
        <Button variant="secondary" loading={testing} disabled={busy && !testing} onClick={onRun}>
          <FlaskConical size={16} strokeWidth={1.75} aria-hidden="true" />
          Testar {local.modelName ?? "o modelo"}
        </Button>
        {check && !testing && (
          <Badge tone={check.ok ? "success" : "danger"} dot>
            {check.ok
              ? `Passou · ${(check.ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`
              : "Não chamou a ferramenta: pode errar nas ações"}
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
  return (
    <div className={styles.address}>
      <Input
        label="Endereço do servidor"
        description="Só endereços deste computador (127.0.0.1 ou localhost)."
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
          Voltar ao padrão
        </button>
      )}
    </div>
  );
}

/** No navegador não há como falar com o programa local: a detecção continua simulada. */
function BrowserLocalSetup({ onDone }: { onDone?: () => void }) {
  const { state, dispatch, local, update } = useLocal();
  const active = state.connection.mode === "local";
  const runtime = localById.get(local.runtime) ?? localRuntimes[0];
  const detect = useFakeAsync();
  return (
    <div className={styles.panel}>
      <TitleWithInfo as="h3" className={styles.title} title="IA local" info="No app desktop o Doable fala com o LM Studio ou o Ollama de verdade. No navegador, esta tela é uma simulação." />
      <Alert tone="info" title="Simulação no navegador">
        Abra o app desktop do Doable para usar a IA local de verdade.
      </Alert>
      <RadioCards
        aria-label="Programa de IA local"
        layout="list"
        value={local.runtime}
        onValueChange={v => {
          detect.cancel();
          const next = localById.get(v as LocalRuntimeId)!;
          update({ runtime: next.id, baseUrl: next.defaultUrl });
        }}
        options={localRuntimes.map(r => ({ value: r.id, label: r.name, description: r.requires }))}
      />
      {local.detected ? (
        <>
          <div className={styles.field}>
            <Select
              label="Modelo"
              placeholder="Escolha um modelo"
              options={runtime.sampleModels.map(m => ({ value: m, label: m }))}
              value={local.model ?? undefined}
              onValueChange={model => update({ model, modelName: model })}
            />
          </div>
          <div className={styles.actions}>
            {!active && (
              <Button
                disabled={!local.model}
                onClick={() => {
                  dispatch({ type: "activateMode", mode: "local" });
                  onDone?.();
                }}
              >
                Usar a IA local
              </Button>
            )}
          </div>
        </>
      ) : (
        <div className={styles.actions}>
          <Button variant="secondary" loading={detect.pending} onClick={() => detect.run(() => update({ detected: true, model: runtime.sampleModels[0], modelName: runtime.sampleModels[0] }))}>
            <Search size={16} strokeWidth={1.75} aria-hidden="true" />
            Procurar o {runtime.name}
          </Button>
        </div>
      )}
    </div>
  );
}
