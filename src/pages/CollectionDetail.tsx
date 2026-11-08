import { ArrowLeft } from "lucide-react";
import { ActionCard } from "@/components/ActionCard";
import { ShareCollectionButton } from "@/components/ShareCollection";
import { Button } from "@/components/arc/button/button";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { actionById, collectionById } from "@/data/catalog";
import { formatInstalls } from "@/lib/format";
import { href, navigate } from "@/lib/router";
import { useStore } from "@/state/context";
import page from "./page.module.css";

export function CollectionDetail({ id }: { id: string }) {
  const { state, dispatch } = useStore();
  const collection = collectionById.get(id);

  if (!collection) {
    return (
      <EmptyState
        title="Coleção não encontrada"
        description="O link pode estar incompleto."
        action={
          <Button variant="secondary" onClick={() => navigate({ name: "marketplace", tab: "colecoes" })}>
            Ver coleções
          </Button>
        }
      />
    );
  }

  const items = collection.actionIds.map(a => actionById.get(a)).filter(a => a !== undefined);
  const missing = collection.actionIds.filter(a => !state.installed[a]);

  return (
    <div className={page.stack}>
      <div className={page.header}>
        <a className={page.back} href={href({ name: "marketplace", tab: "colecoes" })}>
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
          Coleções
        </a>
        <div className={page.headerRow}>
          <div className={page.header}>
            <h1 className={page.title}>{collection.name}</h1>
            <p className={page.lead}>{collection.description}</p>
            <p className={page.sectionHint}>
              por {collection.author} · {formatInstalls(collection.installs)}
            </p>
          </div>
          <div className={page.rowActions}>
            <ShareCollectionButton name={collection.name} actionIds={collection.actionIds} />
            <Button disabled={missing.length === 0} onClick={() => dispatch({ type: "install", ids: missing })}>
              {missing.length === 0 ? "Coleção instalada" : `Instalar ${missing.length === collection.actionIds.length ? "coleção" : `${missing.length} que faltam`}`}
            </Button>
          </div>
        </div>
      </div>
      <div className={page.grid}>
        {items.map(action => (
          <ActionCard key={action.id} action={action} />
        ))}
      </div>
    </div>
  );
}
