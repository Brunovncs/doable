import { ArrowLeft } from "lucide-react";
import { ActionCard } from "@/components/ActionCard";
import { ShareCollectionButton } from "@/components/ShareCollection";
import { Button } from "@/components/arc/button/button";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { actionById, collectionById } from "@/data/catalog";
import { texts } from "@/i18n";
import { href, navigate } from "@/lib/router";
import { useDispatch, useStoreSelector } from "@/state/context";
import page from "./page.module.css";

const t = texts({
  en: {
    notFound: "Collection not found",
    notFoundDetail: "The link may be incomplete.",
    seeCollections: "See collections",
    collections: "Collections",
    count: (n: number) => (n === 1 ? "1 action" : `${n} actions`),
    added: "Collection added",
    addAll: "Add collection",
    addMissing: (n: number) => `Add ${n} missing`,
  },
  "pt-BR": {
    notFound: "Coleção não encontrada",
    notFoundDetail: "O link pode estar incompleto.",
    seeCollections: "Ver coleções",
    collections: "Coleções",
    count: (n: number) => (n === 1 ? "1 ação" : `${n} ações`),
    added: "Coleção adicionada",
    addAll: "Adicionar coleção",
    addMissing: (n: number) => `Adicionar ${n} que faltam`,
  },
  es: {
    notFound: "No se encontró la colección",
    notFoundDetail: "Puede que el enlace esté incompleto.",
    seeCollections: "Ver colecciones",
    collections: "Colecciones",
    count: (n: number) => (n === 1 ? "1 acción" : `${n} acciones`),
    added: "Colección agregada",
    addAll: "Agregar colección",
    addMissing: (n: number) => `Agregar ${n} que faltan`,
  },
});

export function CollectionDetail({ id }: { id: string }) {
  const installed = useStoreSelector(s => s.installed);
  const dispatch = useDispatch();
  const collection = collectionById.get(id);
  const s = t();

  if (!collection) {
    return (
      <EmptyState
        title={s.notFound}
        description={s.notFoundDetail}
        action={
          <Button variant="secondary" onClick={() => navigate({ name: "marketplace", tab: "colecoes" })}>
            {s.seeCollections}
          </Button>
        }
      />
    );
  }

  // Só o que existe no catálogo conta: um id que saiu do OpenDoo não aparece, não é instalado e não entra no total.
  const items = collection.actionIds.map(a => actionById.get(a)).filter(a => a !== undefined);
  const missing = items.filter(a => !installed[a.id]).map(a => a.id);

  return (
    <div className={page.stack}>
      <div className={page.header}>
        <a className={page.back} href={href({ name: "marketplace", tab: "colecoes" })}>
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
          {s.collections}
        </a>
        <div className={page.headerRow}>
          <div className={page.header}>
            <h1 className={page.title}>{collection.name}</h1>
            <p className={page.lead}>{collection.description}</p>
            <p className={page.sectionHint}>
              {s.count(items.length)}
            </p>
          </div>
          <div className={page.rowActions}>
            <ShareCollectionButton name={collection.name} actionIds={items.map(a => a.id)} />
            <Button disabled={missing.length === 0} onClick={() => dispatch({ type: "install", ids: missing })}>
              {missing.length === 0 ? s.added : missing.length === items.length ? s.addAll : s.addMissing(missing.length)}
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
