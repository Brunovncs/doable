import { Share2 } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { CopyButton } from "@/components/arc/copy-button/copy-button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/arc/dialog/dialog";
import styles from "./ShareCollection.module.css";

/** Link de compartilhamento simulado: a coleção vai codificada no próprio link. */
function shareLink(name: string, actionIds: string[]) {
  const bytes = new TextEncoder().encode(JSON.stringify({ name, actions: actionIds }));
  const payload = btoa(Array.from(bytes, b => String.fromCharCode(b)).join(""));
  return `doable://colecao/${payload}`;
}

export function ShareCollectionButton({ name, actionIds }: { name: string; actionIds: string[] }) {
  const link = shareLink(name, actionIds);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <Share2 size={16} strokeWidth={1.75} aria-hidden="true" />
          Compartilhar
        </Button>
      </DialogTrigger>
      <DialogContent title={`Compartilhar ${name}`} description="Quem abrir este link no Doable recebe a mesma coleção, pronta para instalar.">
        <div className={styles.body}>
          <code className={styles.link}>{link}</code>
          <div className={styles.actions}>
            <CopyButton value={link} label="Copiar link" />
          </div>
          <p className={styles.note}>
            {actionIds.length} {actionIds.length === 1 ? "ação" : "ações"}. O link leva só a lista de ações, nenhum dado seu.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
