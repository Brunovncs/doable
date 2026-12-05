import { texts } from "@/i18n";

const t = texts({
  en: {
    dwm: "Windows windows",
    svchost: "Windows services",
    memcompression: "Windows memory compression",
    vmmem: "Virtual machine (WSL or Docker)",
    securityhealth: "Windows Security",
    vanguard: "Riot Vanguard (anti-cheat)",
    amdNoise: "AMD noise suppression",
    realtekAudio: "Realtek Audio",
    hidhideUpdater: "HidHide updater",
    clipchamp: "Clipchamp (video editor)",
    xboxApp: "Xbox app (used by Game Pass)",
    gameBar: "Xbox Game Bar (Win+G)",
    stickyNotes: "Sticky Notes",
    phoneLink: "Phone Link",
    mediaPlayer: "Media Player (music and videos)",
    widgets: "Widgets (news on the taskbar)",
    solitaire: "Solitaire",
    getHelp: "Get Help",
    feedbackHub: "Feedback Hub",
    bingNews: "News (Bing)",
    bingWeather: "Weather (Bing)",
    outlook: "New Outlook",
    consentSetting: "Windows setting, can be undone",
    consentProject: "the folder comes back the next time the project is built",
    consentSoftware: "removes a program or Windows feature",
    consentRollback: "removes the option to go back to the previous version of Windows",
    consentEvidence: "deletes error records that can help investigate crashes",
    consentUserData: "your files: agenticdisk doesn't delete them, it only points them out",
    documents: "Documents",
    downloads: "Downloads",
    desktop: "Desktop",
    pictures: "Pictures",
    videos: "Videos",
    music: "Music",
    temp: "Temporary (TEMP)",
  },
  "pt-BR": {
    dwm: "Janelas do Windows",
    svchost: "Serviços do Windows",
    memcompression: "Compressão de memória do Windows",
    vmmem: "Máquina virtual (WSL ou Docker)",
    securityhealth: "Segurança do Windows",
    vanguard: "Riot Vanguard (antitrapaça)",
    amdNoise: "Supressão de ruído da AMD",
    realtekAudio: "Áudio Realtek",
    hidhideUpdater: "Atualizador do HidHide",
    clipchamp: "Clipchamp (editor de vídeo)",
    xboxApp: "App do Xbox (usado pelo Game Pass)",
    gameBar: "Xbox Game Bar (Win+G)",
    stickyNotes: "Notas Autoadesivas",
    phoneLink: "Vincular ao Celular",
    mediaPlayer: "Media Player (músicas e vídeos)",
    widgets: "Widgets (notícias na barra)",
    solitaire: "Paciência (Solitaire)",
    getHelp: "Obter Ajuda",
    feedbackHub: "Hub de Comentários",
    bingNews: "Notícias (Bing)",
    bingWeather: "Clima (Bing)",
    outlook: "Outlook novo",
    consentSetting: "ajuste do Windows, dá para desfazer",
    consentProject: "a pasta volta na próxima compilação do projeto",
    consentSoftware: "remove um programa ou recurso do Windows",
    consentRollback: "tira a opção de voltar o Windows para a versão anterior",
    consentEvidence: "apaga registros de erros que podem ajudar a investigar travamentos",
    consentUserData: "arquivos seus: o agenticdisk não apaga, só aponta",
    documents: "Documentos",
    downloads: "Downloads",
    desktop: "Área de trabalho",
    pictures: "Imagens",
    videos: "Vídeos",
    music: "Música",
    temp: "Temporários (TEMP)",
  },
  es: {
    dwm: "Ventanas de Windows",
    svchost: "Servicios de Windows",
    memcompression: "Compresión de memoria de Windows",
    vmmem: "Máquina virtual (WSL o Docker)",
    securityhealth: "Seguridad de Windows",
    vanguard: "Riot Vanguard (antitrampas)",
    amdNoise: "Supresión de ruido de AMD",
    realtekAudio: "Audio Realtek",
    hidhideUpdater: "Actualizador de HidHide",
    clipchamp: "Clipchamp (editor de video)",
    xboxApp: "App de Xbox (la usa Game Pass)",
    gameBar: "Xbox Game Bar (Win+G)",
    stickyNotes: "Notas rápidas",
    phoneLink: "Vínculo móvil",
    mediaPlayer: "Reproductor multimedia (música y videos)",
    widgets: "Widgets (noticias en la barra)",
    solitaire: "Solitario (Solitaire)",
    getHelp: "Obtener ayuda",
    feedbackHub: "Centro de opiniones",
    bingNews: "Noticias (Bing)",
    bingWeather: "El tiempo (Bing)",
    outlook: "Nuevo Outlook",
    consentSetting: "ajuste de Windows, se puede deshacer",
    consentProject: "la carpeta vuelve la próxima vez que se compile el proyecto",
    consentSoftware: "quita un programa o una función de Windows",
    consentRollback: "quita la opción de volver a la versión anterior de Windows",
    consentEvidence: "borra registros de errores que pueden ayudar a investigar bloqueos",
    consentUserData: "tus archivos: agenticdisk no los borra, solo los señala",
    documents: "Documentos",
    downloads: "Descargas",
    desktop: "Escritorio",
    pictures: "Imágenes",
    videos: "Videos",
    music: "Música",
    temp: "Temporales (TEMP)",
  },
});

type Key = keyof ReturnType<typeof t>;

/**
 * Nomes de processo e de entradas de inicialização ("msedgewebview2", "RtkAudUService") viram o nome que a pessoa
 * reconhece. Nomes de produto ficam iguais em todo idioma; os que descrevem algo têm tradução (chave de `t`).
 */
const programNames: Record<string, string | { text: Key }> = {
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
  dwm: { text: "dwm" },
  svchost: { text: "svchost" },
  memcompression: { text: "memcompression" },
  vmmem: { text: "vmmem" },
  vmmemwsl: { text: "vmmem" },
  "com.docker.backend": "Docker",
  "docker desktop": "Docker Desktop",
  securityhealth: { text: "securityhealth" },
  riotclient: "Riot Client",
  "riot vanguard": { text: "vanguard" },
  lghub: "Logitech G HUB",
  amdnoisesuppression: { text: "amdNoise" },
  galaxyclient: "GOG Galaxy",
  rtkauduservice: { text: "realtekAudio" },
  nefarius_hidhide_updater: { text: "hidhideUpdater" },
  "compx tray": "COMPX",
  tailscale: "Tailscale",
  epicgameslauncher: "Epic Games",
  "microsoft.windows.devhome": "Dev Home",
};

const named = (name: string | { text: Key }) => (typeof name === "string" ? name : t()[name.text]);

export const programName = (raw: string) => {
  const clean = raw.replace(/\.(exe|lnk)$/i, "").trim();
  const name = programNames[clean.toLowerCase()];
  return name ? named(name) : clean;
};

/** Apps que vêm com o Windows, pelo nome amigável que o agenticdisk manda entre parênteses. */
const appNames: [RegExp, string | { text: Key }][] = [
  [/clipchamp/i, { text: "clipchamp" }],
  [/^xbox app/i, { text: "xboxApp" }],
  [/game bar/i, { text: "gameBar" }],
  [/sticky notes/i, { text: "stickyNotes" }],
  [/phone link/i, { text: "phoneLink" }],
  [/media player/i, { text: "mediaPlayer" }],
  [/widgets/i, { text: "widgets" }],
  [/power automate/i, "Power Automate"],
  [/to do/i, "Microsoft To Do"],
  [/teams/i, "Microsoft Teams"],
  [/solitaire/i, { text: "solitaire" }],
  [/get help/i, { text: "getHelp" }],
  [/feedback hub/i, { text: "feedbackHub" }],
  [/bing news/i, { text: "bingNews" }],
  [/bing weather/i, { text: "bingWeather" }],
  [/outlook/i, { text: "outlook" }],
  [/copilot/i, "Copilot"],
];

export const appName = (raw: string) => {
  const name = appNames.find(([re]) => re.test(raw))?.[1];
  return name ? named(name) : raw;
};

/**
 * O que cada classe de consentimento do agenticdisk custa, para o pedido de confirmação. `cache` (volta sozinho) não
 * precisa de aviso.
 */
const consentNotes: Record<string, Key> = {
  setting: "consentSetting",
  project: "consentProject",
  software: "consentSoftware",
  rollback: "consentRollback",
  evidence: "consentEvidence",
  user_data: "consentUserData",
};

export const consentNote = (consent: string): string => {
  const key = consentNotes[consent];
  return key ? t()[key] : "";
};

/**
 * As pastas do usuário no nome do Windows no idioma do app. No disco elas se chamam sempre em inglês; o files_scan do
 * OpenDoo chama a pasta temporária de "Temporários (TEMP)" (no idioma em que o Rust estiver), reconhecida pelo "(TEMP)".
 */
const folderNames: Record<string, Key> = { Documents: "documents", Downloads: "downloads", Desktop: "desktop", Pictures: "pictures", Videos: "videos", Music: "music" };

export const folderName = (name: string): string => {
  if (name.endsWith("(TEMP)")) return t().temp;
  const key = folderNames[name];
  return key ? t()[key] : name;
};
