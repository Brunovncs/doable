import { useState } from "react";
import { Download, Share2 } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/arc/dialog/dialog";
import { Textarea } from "@/components/arc/textarea/textarea";
import { actionById } from "@/data/catalog";
import { uid } from "@/lib/uid";
import { useStore } from "@/state/context";
import { CopyButton } from "./CopyButton";
import styles from "./ShareCollection.module.css";

const PREFIX = "doable-colecao:";

/** O código de uma coleção: o nome e a lista de ações, em base64. Não leva nenhum dado da pessoa. */
function shareCode(name: string, actionIds: string[]) {
  const bytes = new TextEncoder().encode(JSON.stringify({ name, actions: actionIds }));
  return PREFIX + btoa(Array.from(bytes, b => String.fromCharCode(b)).join(""));
}

/** Lê um código colado. Ações que este Doable não conhece ficam de fora; sem nenhuma conhecida, o código não vale. */
function parseShareCode(text: string): { name: string; actionIds: string[] } | null {
  const at = text.indexOf(PREFIX);
  if (at < 0) return null;
  try {
    const raw = atob(text.slice(at + PREFIX.length).trim().split(/\s/)[0]);
    const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, c => c.charCodeAt(0)))) as { name?: unknown; actions?: unknown };
    const actionIds = (Array.isArray(data.actions) ? data.actions : []).map(String).filter(id => actionById.has(id));
    const name = typeof data.name === "string" && data.name.trim() ? data.name.trim().slice(0, 60) : "Coleção importada";
    return actionIds.length ? { name, actionIds: [...new Set(actionIds)] } : null;
  } catch {
    return null;
  }
}

export function ShareCollectionButton({ name, actionIds }: { name: string; actionIds: string[] }) {
  const code = shareCode(name, actionIds);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <Share2 size={16} strokeWidth={1.75} aria-hidden="true" />
          Compartilhar
        </Button>
      </DialogTrigger>
      <DialogContent title={`Compartilhar ${name}`} description="Mande este código para alguém. No Doable, a pessoa cola em Minhas ações, Importar coleção.">
        <div className={styles.body}>
          <code className={styles.link}>{code}</code>
          <div className={styles.actions}>
            <CopyButton value={code} label="Copiar código" />
          </div>
          <p className={styles.note}>
            {actionIds.length} {actionIds.length === 1 ? "ação" : "ações"}. O código leva só a lista de ações, nenhum dado seu.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Cola um código de coleção: as ações entram na biblioteca e a coleção vira uma categoria. */
export function ImportCollectionButton() {
  const { state, dispatch } = useStore();
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string | null>(null);

  const importCode = () => {
    const parsed = parseShareCode(text);
    if (!parsed) return setError("Este código não é de uma coleção do Doable, ou as ações dele não existem nesta versão.");
    const taken = state.customCategories.some(c => c.name.toLocaleLowerCase("pt-BR") === parsed.name.toLocaleLowerCase("pt-BR"));
    const name = taken ? `${parsed.name} (importada)` : parsed.name;
    dispatch({ type: "install", ids: parsed.actionIds });
    dispatch({ type: "addCategory", category: { id: uid("cat"), name, actionIds: parsed.actionIds } });
    setDone(`${name}: ${parsed.actionIds.length} ${parsed.actionIds.length === 1 ? "ação adicionada" : "ações adicionadas"}.`);
    setText("");
  };

  return (
    <Dialog
      onOpenChange={open => {
        if (open) return;
        setText("");
        setError(undefined);
        setDone(null);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="secondary">
          <Download size={16} strokeWidth={1.75} aria-hidden="true" />
          Importar coleção
        </Button>
      </DialogTrigger>
      <DialogContent title="Importar coleção" description="Cole o código que alguém compartilhou com você.">
        <div className={styles.body}>
          {done ? (
            <p className={styles.note}>{done}</p>
          ) : (
            <Textarea
              label="Código da coleção"
              placeholder={`${PREFIX}...`}
              value={text}
              error={error}
              rows={4}
              onChange={event => {
                setText(event.target.value);
                setError(undefined);
              }}
            />
          )}
          <div className={styles.actions}>
            {done ? (
              <DialogClose asChild>
                <Button>Pronto</Button>
              </DialogClose>
            ) : (
              <Button disabled={!text.trim()} onClick={importCode}>
                Importar
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
