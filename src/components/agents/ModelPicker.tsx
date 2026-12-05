import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { useAgentModels } from "@/agent/useAgents";
import { agentById, type AgentId } from "@/data/agents";
import list from "@/components/arc/select/select.module.css";
import { texts } from "@/i18n";
import { AgentLogo } from "./AgentLogo";
import styles from "./ModelPicker.module.css";

const t = texts({
  en: { default: "Default model", label: (agent: string, model: string) => `${agent} model: ${model}` },
  "pt-BR": { default: "Modelo padrão", label: (agent: string, model: string) => `Modelo do ${agent}: ${model}` },
  es: { default: "Modelo predeterminado", label: (agent: string, model: string) => `Modelo de ${agent}: ${model}` },
});

/**
 * O modelo do agente, escolhido no próprio chat. Sem `value`, o agente usa o padrão dele. A lista vem do agente; um
 * modelo escolhido antes que ele não liste mais continua na lista, para a escolha não sumir sem aviso.
 */
export function ModelPicker({ agent, value, onChange, disabled = false }: { agent: AgentId; value?: string; onChange: (model: string) => void; disabled?: boolean }) {
  const info = agentById.get(agent);
  const known = useAgentModels(agent);
  const models = known?.models ?? [];
  const options = value && !models.some(m => m.id === value) ? [{ id: value, name: value, description: null }, ...models] : models;
  const selected = value ?? known?.defaultModel ?? undefined;
  const name = options.find(m => m.id === selected)?.name ?? selected ?? t().default;
  if (!info) return null;

  return (
    <SelectPrimitive.Root value={selected ?? ""} onValueChange={onChange} disabled={disabled || models.length === 0}>
      <SelectPrimitive.Trigger className={styles.trigger} aria-label={t().label(info.name, name)}>
        <AgentLogo agent={info} size={20} />
        <span className={styles.name}>{name}</span>
        <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" className={styles.chevron} />
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content className={`${list.content} ${styles.list}`} position="popper" sideOffset={4} collisionPadding={12}>
          <SelectPrimitive.ScrollUpButton className={list.scrollButton}>
            <ChevronUp size={16} strokeWidth={1.75} aria-hidden="true" />
          </SelectPrimitive.ScrollUpButton>
          <SelectPrimitive.Viewport className={list.viewport}>
            {options.map(m => (
              <SelectPrimitive.Item key={m.id} value={m.id} className={list.item} title={m.description ?? undefined}>
                <SelectPrimitive.ItemText>{m.name}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator className={list.indicator}>
                  <Check size={16} strokeWidth={1.75} aria-hidden="true" />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
          <SelectPrimitive.ScrollDownButton className={list.scrollButton}>
            <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
          </SelectPrimitive.ScrollDownButton>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
