import { RadioCards } from "@/components/arc/radio-cards/radio-cards";
import { modes, type ExecMode } from "@/data/connections";
import { tr } from "@/i18n";

export function ModePicker({ value, onChange }: { value: ExecMode; onChange: (mode: ExecMode) => void }) {
  return (
    <RadioCards
      aria-label={tr("Your AI", "Sua IA", "Tu IA")}
      layout="list"
      value={value}
      onValueChange={v => onChange(v as ExecMode)}
      options={modes.map(m => ({ value: m.id, label: m.name, description: m.summary }))}
    />
  );
}
