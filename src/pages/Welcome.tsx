import { useState } from "react";
import { Cloud, Cpu, KeyRound } from "lucide-react";
import { ActionIcon } from "@/components/ActionIcon";
import { AgentSetup, type OtherOption } from "@/components/agents/AgentSetup";
import { ModeSetup } from "@/components/ModeSetup";
import { Button } from "@/components/arc/button/button";
import { actionById } from "@/data/catalog";
import { modes, type ExecMode } from "@/data/connections";
import { navigate } from "@/lib/router";
import { useCommands } from "@/state/commands";
import { useDispatch } from "@/state/context";
import page from "./page.module.css";
import styles from "./Welcome.module.css";

const icons: Partial<Record<ExecMode, OtherOption["icon"]>> = {
  local: <Cpu size={18} strokeWidth={1.75} aria-hidden="true" />,
  openrouter: <Cloud size={18} strokeWidth={1.75} aria-hidden="true" />,
  byok: <KeyRound size={18} strokeWidth={1.75} aria-hidden="true" />,
};

/** Os outros jeitos de rodar ficam em "Mais opções": quem está começando escolhe pela conta que já tem. */
const others: OtherOption[] = modes.filter(m => m.id !== "external").map(m => ({ id: m.id, name: m.name, summary: m.summary, icon: icons[m.id] }));

/** O primeiro uso sugerido: uma ação de verdade (agenticdisk), que só lê e mostra o resultado em menos de um minuto. */
const firstAction = actionById.get("analisar-pc");

/**
 * A tela de configuração: aparece ao abrir o app enquanto nada estiver pronto para rodar as ações. Depois de
 * conectar, sugere um primeiro uso em vez de largar a pessoa na home.
 */
export function Welcome({ onDone }: { onDone: () => void }) {
  const dispatch = useDispatch();
  const { runAction } = useCommands();
  const [connected, setConnected] = useState(false);

  const goHome = () => {
    navigate({ name: "home" });
    onDone();
  };

  return (
    <main className={styles.screen}>
      <div className={styles.column}>
        <div className={styles.top}>
          <div className={styles.brand}>
            <span className={styles.mark} aria-hidden="true" />
            Doable
          </div>
          {!connected && (
            <button
              type="button"
              className={styles.skip}
              onClick={() => {
                dispatch({ type: "finishSetup" });
                goHome();
              }}
            >
              Agora não
            </button>
          )}
        </div>

        {connected ? (
          <section className={styles.ready} aria-labelledby="ready">
            <header className={styles.hero}>
              <h1 id="ready" className={page.title}>
                Tudo pronto.
              </h1>
              <p className={page.lead}>Que tal um primeiro teste? Ele só olha o computador, e nada muda sem você confirmar.</p>
            </header>
            {firstAction && (
              <div className={styles.first}>
                <ActionIcon name={firstAction.icon} size={24} className={styles.firstIcon} />
                <div className={styles.firstText}>
                  <span className={styles.firstName}>{firstAction.name}</span>
                  <span className={styles.firstSummary}>{firstAction.summary}</span>
                </div>
              </div>
            )}
            <div className={styles.readyActions}>
              {firstAction && (
                <Button
                  onClick={() => {
                    runAction(firstAction.id);
                    onDone();
                  }}
                >
                  Descobrir agora
                </Button>
              )}
              <Button variant="ghost" onClick={goHome}>
                Ir para o início
              </Button>
            </div>
          </section>
        ) : (
          <>
            <header className={styles.hero}>
              <h1 className={page.title}>A IA que resolve de verdade.</h1>
              <p className={page.lead}>Conecte a IA que você já usa. Ela resolve tarefas no seu computador e pede a sua permissão antes de mudar algo.</p>
            </header>

            <AgentSetup
              onDone={() => setConnected(true)}
              others={others}
              renderOther={id => <ModeSetup key={id} mode={id as ExecMode} onDone={() => setConnected(true)} />}
            />
          </>
        )}
      </div>
    </main>
  );
}
