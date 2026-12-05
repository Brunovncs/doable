/** Nomes de processo e de entradas de inicialização ("msedgewebview2", "RtkAudUService") viram o nome que a pessoa reconhece. */
const programNames: Record<string, string> = {
  msedgewebview2: "Microsoft Edge WebView2",
  msedge: "Microsoft Edge",
  chrome: "Google Chrome",
  brave: "Brave",
  firefox: "Firefox",
  code: "VS Code",
  node: "Node.js",
  java: "Java",
  javaw: "Java",
  explorer: "Windows Explorer",
  discord: "Discord",
  spotify: "Spotify",
  steam: "Steam",
  steamwebhelper: "Steam",
  "lm studio": "LM Studio",
  claude: "Claude",
  teams: "Microsoft Teams",
  "ms-teams": "Microsoft Teams",
  msteams: "Microsoft Teams",
  onedrive: "OneDrive",
  dwm: "Janelas do Windows",
  svchost: "Serviços do Windows",
  memcompression: "Compressão de memória do Windows",
  vmmem: "Máquina virtual (WSL ou Docker)",
  vmmemwsl: "Máquina virtual (WSL ou Docker)",
  "com.docker.backend": "Docker",
  "docker desktop": "Docker Desktop",
  securityhealth: "Segurança do Windows",
  riotclient: "Riot Client",
  "riot vanguard": "Riot Vanguard (antitrapaça)",
  lghub: "Logitech G HUB",
  amdnoisesuppression: "Supressão de ruído da AMD",
  galaxyclient: "GOG Galaxy",
  rtkauduservice: "Áudio Realtek",
  nefarius_hidhide_updater: "Atualizador do HidHide",
  "compx tray": "COMPX",
  tailscale: "Tailscale",
  epicgameslauncher: "Epic Games",
  "microsoft.windows.devhome": "Dev Home",
};

export const programName = (raw: string) => {
  const clean = raw.replace(/\.(exe|lnk)$/i, "").trim();
  return programNames[clean.toLowerCase()] ?? clean;
};

/** Apps que vêm com o Windows, pelo nome amigável que o agenticdisk manda entre parênteses. */
const appNames: [RegExp, string][] = [
  [/clipchamp/i, "Clipchamp (editor de vídeo)"],
  [/^xbox app/i, "App do Xbox (usado pelo Game Pass)"],
  [/game bar/i, "Xbox Game Bar (Win+G)"],
  [/sticky notes/i, "Notas Autoadesivas"],
  [/phone link/i, "Vincular ao Celular"],
  [/media player/i, "Media Player (músicas e vídeos)"],
  [/widgets/i, "Widgets (notícias na barra)"],
  [/power automate/i, "Power Automate"],
  [/to do/i, "Microsoft To Do"],
  [/teams/i, "Microsoft Teams"],
  [/solitaire/i, "Paciência (Solitaire)"],
  [/get help/i, "Obter Ajuda"],
  [/feedback hub/i, "Hub de Comentários"],
  [/bing news/i, "Notícias (Bing)"],
  [/bing weather/i, "Clima (Bing)"],
  [/outlook/i, "Outlook novo"],
  [/copilot/i, "Copilot"],
];

export const appName = (raw: string) => appNames.find(([re]) => re.test(raw))?.[1] ?? raw;

/**
 * O que cada classe de consentimento do agenticdisk custa, para o pedido de confirmação. `cache` (volta sozinho) não
 * precisa de aviso.
 */
export const consentNotes: Record<string, string> = {
  setting: "ajuste do Windows, dá para desfazer",
  project: "a pasta volta na próxima compilação do projeto",
  software: "remove um programa ou recurso do Windows",
  rollback: "tira a opção de voltar o Windows para a versão anterior",
  evidence: "apaga registros de erros que podem ajudar a investigar travamentos",
  user_data: "arquivos seus: o agenticdisk não apaga, só aponta",
};
