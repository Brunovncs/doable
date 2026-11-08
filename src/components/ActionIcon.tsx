import {
  CalendarClock,
  CloudSun,
  Copy,
  FileUser,
  FolderDown,
  FolderTree,
  Gauge,
  HardDrive,
  Images,
  KeyRound,
  MessageSquare,
  Monitor,
  Newspaper,
  Plane,
  Printer,
  Router,
  ShieldAlert,
  Sparkles,
  Table,
  Tag,
  Wallet,
  Wifi,
  type LucideIcon,
} from "lucide-react";

const icons: Record<string, LucideIcon> = {
  monitor: Monitor,
  gauge: Gauge,
  "cloud-sun": CloudSun,
  "folder-down": FolderDown,
  newspaper: Newspaper,
  "hard-drive": HardDrive,
  wifi: Wifi,
  router: Router,
  copy: Copy,
  "folder-tree": FolderTree,
  table: Table,
  "shield-alert": ShieldAlert,
  "key-round": KeyRound,
  wallet: Wallet,
  tag: Tag,
  plane: Plane,
  printer: Printer,
  images: Images,
  "calendar-clock": CalendarClock,
  "file-user": FileUser,
  chat: MessageSquare,
};

export function ActionIcon({ name, size = 20, className }: { name: string; size?: number; className?: string }) {
  const Icon = icons[name] ?? Sparkles;
  return <Icon size={size} strokeWidth={1.75} aria-hidden="true" className={className} />;
}
