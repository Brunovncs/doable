import type { Tone, Visual } from "@/data/types";
import { locale, texts } from "@/i18n";
import { appName, consentNote, folderName, programName } from "./names";

/**
 * Blocos visuais montados do JSON do agenticdisk (pc_overview, pc_plan, pc_disk, pc_preview, pc_clean_preview,
 * pc_inspect, pc_history, pc_explain; pc_rules e pc_goals não viram quadro). Os textos
 * dele vêm em inglês: os nomes conhecidos ganham uma versão no idioma do app, o resto aparece como veio.
 */
export function agenticdiskVisuals(name: string, r: Record<string, unknown>): Visual[] {
  switch (name) {
    case "pc_overview":
      return overview(r);
    case "pc_plan":
      return plan(r);
    case "pc_disk":
      return disk(r);
    case "pc_preview":
      return preview(r);
    case "pc_clean_preview":
      return cleanPreview(r);
    case "pc_inspect":
      return inspect(r);
    case "pc_history":
      return history(r);
    case "pc_explain":
      return explain(r);
    default:
      return [];
  }
}

const t = texts({
  en: {
    lessThan1Mb: "less than 1 MB",
    safe: "Safe",
    caution: "Be careful",
    manual: "Your call",
    disk: (mount: string) => `Disk ${mount}`,
    freeOf: (free: string, total: string) => `${free} free of ${total}`,
    memory: "Memory",
    inTotal: (size: string) => `${size} in total`,
    yourComputerNow: "Your computer right now",
    spaceToFree: "Space you can free up",
    safeToClean: "Safe to clean",
    needsYourDecision: "Needs your decision",
    noBlueScreens: (days: number) => `No blue screens in the last ${days} days`,
    noCrashDetail: "Windows hasn't frozen or shut down on its own.",
    blueScreens: (n: number) => (n === 1 ? "1 blue screen" : `${n} blue screens`),
    unexpectedShutdowns: (n: number) => (n === 1 ? "1 unexpected shutdown" : `${n} unexpected shutdowns`),
    problemsTitle: (parts: string[], days: number) => `${parts.join(" and ")} in the last ${days} days`,
    lastBlueScreen: (date: string) => ` The last blue screen was on ${date}.`,
    notNormal: (last: string) => `This isn't normal and is worth looking into.${last}`,
    display: "Graphics",
    net: "Network",
    media: "Audio",
    bluetooth: "Bluetooth",
    mainDrivers: "Main drivers",
    driversCaption: "Installed version and how long ago it came out",
    driverAge: (version: string, months: number) =>
      `Version ${version}, ${months < 1 ? "from this month" : months < 12 ? `from ${months} ${months === 1 ? "month" : "months"} ago` : `from ${Math.floor(months / 12)} ${months < 24 ? "year" : "years"} ago`}`,
    old: "Old",
    recent: "Recent",
    scanToday: "Quick scan done today",
    lastScan: (days: number) => `Last quick scan ${days} days ago`,
    signaturesCurrent: "protection up to date",
    signaturesAge: (days: number) => `protection from ${days} days ago`,
    tamperOn: "tamper protection on",
    antivirusOn: "Windows antivirus is on",
    antivirusOff: "Windows antivirus is off",
    serious: "Serious",
    warning: "Warning",
    minor: "Minor",
    whatIFound: "What I found",
    sameError: (what: string) => `All with the same error: ${what}`,
    code: (code: string) => `code ${code}`,
    differentErrors: (n: number) => `${n} different errors`,
    blueScreensPerMonth: "Blue screens per month",
    failingServices: "Services that fail when Windows starts",
    times: (n: number) => (n === 1 ? "1 time" : `${n} times`),
    lastOn: (date: string) => `last on ${date}`,
    groupStartup: "Open when Windows starts",
    groupApps: "Apps that came with Windows",
    groupDevices: "Devices with problems",
    groupDrivers: "Leftover drivers",
    groupSettings: "Windows settings",
    bloatApps: (n: string) => `${n} preinstalled apps hardly anyone uses`,
    orphanDriver: (name: string) => `Leftover driver from an uninstalled program (${name})`,
    gpuDriverAge: (name: string, months: string) => `${name} graphics driver, ${months} months old`,
    findBlueScreenCause: (n: string, days: string) => `Find out what caused the ${n} blue screens in the last ${days} days`,
    lowSpace: (drive: string, free: string, total: string) => `Disk ${drive} is low on space: ${free} free of ${total}`,
    otherSuggestions: "Other suggestions",
    whatToTurnOff: "What you can turn off",
    whatToFix: "What to fix",
    gamingTweaks: "Tweaks for games",
    canUndo: "can be undone",
    canReinstall: "can be reinstalled",
    comesBack: "comes back on its own",
    folders: (n: number) => `${n} folders`,
    needsAdmin: "needs administrator",
    memoryNow: "Memory right now",
    memoryInUse: "Memory in use",
    ofTotal: (part: string, total: string) => `${part} of ${total}`,
    staleGpuDriver: (months: string) => `Graphics driver not updated in ${months} months`,
    staleGpuDriverDetail: (name: string) => `${name}. Old graphics drivers often cause freezes and lower performance in games.`,
    servicesFailed: (n: string) => `${n} services failed when Windows started`,
    servicesFailedDetail: "Programs that try to open with the system and can't. Worth checking if you still use them.",
    safeAmount: (size: string) => `${size} safe`,
    showingOf: (shown: number, total: number) => `showing ${shown} of ${total}`,
    whatToFree: "What you can free up",
    nothingToFix: "Nothing to fix in security",
    nothingToFixDetail: "Windows has its main protections turned on.",
    items: (n: number) => `${n} ${n === 1 ? "item" : "items"}`,
    itemsShowing: (count: string, shown: number) => `${count}, showing ${shown}`,
    goalSpace: "Disk cleanup",
    goalPrivacy: "Privacy",
    goalDebloat: "Apps and startup",
    goalSecurity: "Security",
    goalSpeed: "Speed",
    goalGaming: "Games",
    goalStability: "Stability",
    goalAll: "General tweaks",
    change: "Change",
    noChanges: "No changes made yet",
    noChangesDetail: "When you approve a change, it shows up here and, if possible, can be undone.",
    changesMade: "Changes already made",
    undone: "Undone",
    undoable: "Can be undone",
    permanent: "Permanent",
    pathMissing: "That path doesn't exist",
    checkName: "Check that the name is right.",
    canDelete: (name: string) => `You can delete what's in ${name}`,
    dontDelete: (name: string) => `Don't delete ${name}`,
    checkFirst: (name: string) => `${name}: check before deleting`,
    changedToday: "changed today",
    unchangedFor: (days: number) => `no changes in ${days} days`,
    changedAgo: (days: number) => `changed ${days} days ago`,
    takesUp: (size: string) => `takes up ${size}`,
    others: "Others",
    whatsInside: "What's inside",
    otherFolders: "Other folders",
    whatFills: (name: string) => `What's taking up ${name}`,
    theDisk: "the disk",
    whereToFree: "Where you can free up space",
    frees: (size: string) => `Frees ${size}`,
    whatWillChange: "What will change",
    keepsRecent: "keeps recent files",
    partInUse: "some of it is in use",
    nothingToFree: "Nothing to free",
    cleanupFrees: "How much the cleanup frees",
    nothingDeletedYet: (size: string) => `${size} in total, nothing deleted yet`,
    freesLower: (size: string) => `frees ${size}`,
    youRunScript: "you run the script as administrator",
    refused: "can't be done, left out",
    stopsAtStartup: (label: string) => `${label} stops opening when Windows starts`,
    remove: (label: string) => `Remove ${label}`,
    changes: (n: number) => (n === 1 ? "1 change" : `${n} changes`),
    doAndFree: (count: string, size: string) => `Make ${count} and free up ${size}?`,
    doOnComputer: (count: string) => `Make ${count} on your computer?`,
    onlyList: "Only what's on the list is changed. Your documents and personal files are never deleted.",
    scriptNote: "Items that need administrator don't run now: they become a script for you to review and run.",
    showingItems: (shown: number, total: number) => `Showing ${shown} of ${total} items.`,
  },
  "pt-BR": {
    lessThan1Mb: "menos de 1 MB",
    safe: "Seguro",
    caution: "Com cuidado",
    manual: "Você decide",
    disk: (mount: string) => `Disco ${mount}`,
    freeOf: (free: string, total: string) => `${free} livres de ${total}`,
    memory: "Memória",
    inTotal: (size: string) => `${size} no total`,
    yourComputerNow: "Seu computador agora",
    spaceToFree: "Espaço que dá para liberar",
    safeToClean: "Seguro de limpar",
    needsYourDecision: "Precisa da sua decisão",
    noBlueScreens: (days: number) => `Nenhuma tela azul nos últimos ${days} dias`,
    noCrashDetail: "O Windows não travou nem desligou sozinho.",
    blueScreens: (n: number) => `${n} ${n === 1 ? "tela azul" : "telas azuis"}`,
    unexpectedShutdowns: (n: number) => `${n} ${n === 1 ? "desligamento inesperado" : "desligamentos inesperados"}`,
    problemsTitle: (parts: string[], days: number) => `${parts.join(" e ")} nos últimos ${days} dias`,
    lastBlueScreen: (date: string) => ` A última tela azul foi em ${date}.`,
    notNormal: (last: string) => `Isso não é normal e vale investigar.${last}`,
    display: "Vídeo",
    net: "Rede",
    media: "Áudio",
    bluetooth: "Bluetooth",
    mainDrivers: "Drivers principais",
    driversCaption: "Versão instalada e há quanto tempo ela saiu",
    driverAge: (version: string, months: number) =>
      `Versão ${version}, ${months < 1 ? "deste mês" : months < 12 ? `de ${months} ${months === 1 ? "mês" : "meses"} atrás` : `de ${Math.floor(months / 12)} ${months < 24 ? "ano" : "anos"} atrás`}`,
    old: "Antigo",
    recent: "Recente",
    scanToday: "Verificação rápida feita hoje",
    lastScan: (days: number) => `Última verificação rápida há ${days} dias`,
    signaturesCurrent: "proteção atualizada",
    signaturesAge: (days: number) => `proteção de ${days} dias atrás`,
    tamperOn: "proteção contra alterações ligada",
    antivirusOn: "Antivírus do Windows ligado",
    antivirusOff: "Antivírus do Windows desligado",
    serious: "Grave",
    warning: "Atenção",
    minor: "Leve",
    whatIFound: "O que achei",
    sameError: (what: string) => `Todas com o mesmo erro: ${what}`,
    code: (code: string) => `código ${code}`,
    differentErrors: (n: number) => `${n} erros diferentes`,
    blueScreensPerMonth: "Telas azuis por mês",
    failingServices: "Serviços que falham ao ligar o Windows",
    times: (n: number) => `${n} ${n === 1 ? "vez" : "vezes"}`,
    lastOn: (date: string) => `a última em ${date}`,
    groupStartup: "Abrem junto com o Windows",
    groupApps: "Apps que vieram com o Windows",
    groupDevices: "Dispositivos com problema",
    groupDrivers: "Drivers esquecidos",
    groupSettings: "Ajustes do Windows",
    bloatApps: (n: string) => `${n} apps pré-instalados que quase ninguém usa`,
    orphanDriver: (name: string) => `Driver esquecido de um programa desinstalado (${name})`,
    gpuDriverAge: (name: string, months: string) => `Driver de vídeo ${name} com ${months} meses`,
    findBlueScreenCause: (n: string, days: string) => `Descobrir a causa das ${n} telas azuis dos últimos ${days} dias`,
    lowSpace: (drive: string, free: string, total: string) => `Disco ${drive} com pouco espaço: ${free} livres de ${total}`,
    otherSuggestions: "Outras sugestões",
    whatToTurnOff: "O que dá para desligar",
    whatToFix: "O que corrigir",
    gamingTweaks: "Ajustes para jogos",
    canUndo: "dá para desfazer",
    canReinstall: "dá para reinstalar",
    comesBack: "volta sozinho",
    folders: (n: number) => `${n} pastas`,
    needsAdmin: "precisa de administrador",
    memoryNow: "Memória agora",
    memoryInUse: "Memória em uso",
    ofTotal: (part: string, total: string) => `${part} de ${total}`,
    staleGpuDriver: (months: string) => `Driver de vídeo com ${months} meses sem atualizar`,
    staleGpuDriverDetail: (name: string) => `${name}. Drivers antigos de vídeo costumam causar travamentos e queda de desempenho em jogos.`,
    servicesFailed: (n: string) => `${n} serviços falharam ao iniciar o Windows`,
    servicesFailedDetail: "Programas que tentam abrir junto com o sistema e não conseguem. Vale ver se eles ainda são usados.",
    safeAmount: (size: string) => `${size} seguros`,
    showingOf: (shown: number, total: number) => `mostrando ${shown} de ${total}`,
    whatToFree: "O que dá para liberar",
    nothingToFix: "Nada para corrigir na segurança",
    nothingToFixDetail: "O Windows está com as proteções principais ligadas.",
    items: (n: number) => `${n} ${n === 1 ? "item" : "itens"}`,
    itemsShowing: (count: string, shown: number) => `${count}, mostrando ${shown}`,
    goalSpace: "Limpeza do disco",
    goalPrivacy: "Privacidade",
    goalDebloat: "Apps e inicialização",
    goalSecurity: "Segurança",
    goalSpeed: "Velocidade",
    goalGaming: "Jogos",
    goalStability: "Estabilidade",
    goalAll: "Ajustes gerais",
    change: "Mudança",
    noChanges: "Nenhuma mudança feita ainda",
    noChangesDetail: "Quando você aprovar uma mudança, ela aparece aqui e, se der, pode ser desfeita.",
    changesMade: "Mudanças já feitas",
    undone: "Desfeita",
    undoable: "Dá para desfazer",
    permanent: "Definitiva",
    pathMissing: "Esse caminho não existe",
    checkName: "Confira se o nome está certo.",
    canDelete: (name: string) => `Dá para apagar o que tem em ${name}`,
    dontDelete: (name: string) => `Não apague ${name}`,
    checkFirst: (name: string) => `${name}: confira antes de apagar`,
    changedToday: "mudou hoje",
    unchangedFor: (days: number) => `sem mudanças há ${days} dias`,
    changedAgo: (days: number) => `mudou há ${days} dias`,
    takesUp: (size: string) => `ocupa ${size}`,
    others: "Outros",
    whatsInside: "O que tem dentro",
    otherFolders: "Outras pastas",
    whatFills: (name: string) => `O que ocupa ${name}`,
    theDisk: "o disco",
    whereToFree: "Onde dá para liberar",
    frees: (size: string) => `Libera ${size}`,
    whatWillChange: "O que vai mudar",
    keepsRecent: "guarda os arquivos recentes",
    partInUse: "parte está em uso",
    nothingToFree: "Nada a liberar",
    cleanupFrees: "Quanto a limpeza libera",
    nothingDeletedYet: (size: string) => `${size} no total, nada foi apagado ainda`,
    freesLower: (size: string) => `libera ${size}`,
    youRunScript: "você roda o script como administrador",
    refused: "não dá para fazer, fica de fora",
    stopsAtStartup: (label: string) => `${label} deixa de abrir junto com o Windows`,
    remove: (label: string) => `Remover ${label}`,
    changes: (n: number) => (n === 1 ? "1 mudança" : `${n} mudanças`),
    doAndFree: (count: string, size: string) => `Fazer ${count} e liberar ${size}?`,
    doOnComputer: (count: string) => `Fazer ${count} no seu computador?`,
    onlyList: "Só o que está na lista é alterado. Seus documentos e arquivos pessoais nunca são apagados.",
    scriptNote: "Os itens que precisam de administrador não rodam agora: viram um script para você revisar e rodar.",
    showingItems: (shown: number, total: number) => `Mostrando ${shown} de ${total} itens.`,
  },
  es: {
    lessThan1Mb: "menos de 1 MB",
    safe: "Seguro",
    caution: "Con cuidado",
    manual: "Tú decides",
    disk: (mount: string) => `Disco ${mount}`,
    freeOf: (free: string, total: string) => `${free} libres de ${total}`,
    memory: "Memoria",
    inTotal: (size: string) => `${size} en total`,
    yourComputerNow: "Tu computadora ahora",
    spaceToFree: "Espacio que puedes liberar",
    safeToClean: "Seguro de limpiar",
    needsYourDecision: "Necesita tu decisión",
    noBlueScreens: (days: number) => `Ninguna pantalla azul en los últimos ${days} días`,
    noCrashDetail: "Windows no se ha trabado ni apagado solo.",
    blueScreens: (n: number) => `${n} ${n === 1 ? "pantalla azul" : "pantallas azules"}`,
    unexpectedShutdowns: (n: number) => `${n} ${n === 1 ? "apagado inesperado" : "apagados inesperados"}`,
    problemsTitle: (parts: string[], days: number) => `${parts.join(" y ")} en los últimos ${days} días`,
    lastBlueScreen: (date: string) => ` La última pantalla azul fue el ${date}.`,
    notNormal: (last: string) => `Esto no es normal y vale la pena investigarlo.${last}`,
    display: "Video",
    net: "Red",
    media: "Audio",
    bluetooth: "Bluetooth",
    mainDrivers: "Controladores principales",
    driversCaption: "Versión instalada y hace cuánto salió",
    driverAge: (version: string, months: number) =>
      `Versión ${version}, ${months < 1 ? "de este mes" : months < 12 ? `de hace ${months} ${months === 1 ? "mes" : "meses"}` : `de hace ${Math.floor(months / 12)} ${months < 24 ? "año" : "años"}`}`,
    old: "Antiguo",
    recent: "Reciente",
    scanToday: "Análisis rápido hecho hoy",
    lastScan: (days: number) => `Último análisis rápido hace ${days} días`,
    signaturesCurrent: "protección actualizada",
    signaturesAge: (days: number) => `protección de hace ${days} días`,
    tamperOn: "protección contra alteraciones activada",
    antivirusOn: "Antivirus de Windows activado",
    antivirusOff: "Antivirus de Windows desactivado",
    serious: "Grave",
    warning: "Atención",
    minor: "Leve",
    whatIFound: "Lo que encontré",
    sameError: (what: string) => `Todas con el mismo error: ${what}`,
    code: (code: string) => `código ${code}`,
    differentErrors: (n: number) => `${n} errores distintos`,
    blueScreensPerMonth: "Pantallas azules por mes",
    failingServices: "Servicios que fallan al iniciar Windows",
    times: (n: number) => `${n} ${n === 1 ? "vez" : "veces"}`,
    lastOn: (date: string) => `la última el ${date}`,
    groupStartup: "Se abren al iniciar Windows",
    groupApps: "Apps que vinieron con Windows",
    groupDevices: "Dispositivos con problemas",
    groupDrivers: "Controladores olvidados",
    groupSettings: "Ajustes de Windows",
    bloatApps: (n: string) => `${n} apps preinstaladas que casi nadie usa`,
    orphanDriver: (name: string) => `Controlador olvidado de un programa desinstalado (${name})`,
    gpuDriverAge: (name: string, months: string) => `Controlador de video ${name} con ${months} meses`,
    findBlueScreenCause: (n: string, days: string) => `Averiguar la causa de las ${n} pantallas azules de los últimos ${days} días`,
    lowSpace: (drive: string, free: string, total: string) => `Disco ${drive} con poco espacio: ${free} libres de ${total}`,
    otherSuggestions: "Otras sugerencias",
    whatToTurnOff: "Lo que puedes desactivar",
    whatToFix: "Lo que hay que corregir",
    gamingTweaks: "Ajustes para juegos",
    canUndo: "se puede deshacer",
    canReinstall: "se puede reinstalar",
    comesBack: "vuelve solo",
    folders: (n: number) => `${n} carpetas`,
    needsAdmin: "necesita administrador",
    memoryNow: "Memoria ahora",
    memoryInUse: "Memoria en uso",
    ofTotal: (part: string, total: string) => `${part} de ${total}`,
    staleGpuDriver: (months: string) => `Controlador de video sin actualizar hace ${months} meses`,
    staleGpuDriverDetail: (name: string) => `${name}. Los controladores de video antiguos suelen causar bloqueos y bajo rendimiento en juegos.`,
    servicesFailed: (n: string) => `${n} servicios fallaron al iniciar Windows`,
    servicesFailedDetail: "Programas que intentan abrirse con el sistema y no lo logran. Vale la pena ver si todavía los usas.",
    safeAmount: (size: string) => `${size} seguros`,
    showingOf: (shown: number, total: number) => `mostrando ${shown} de ${total}`,
    whatToFree: "Lo que puedes liberar",
    nothingToFix: "Nada que corregir en seguridad",
    nothingToFixDetail: "Windows tiene activadas las protecciones principales.",
    items: (n: number) => `${n} ${n === 1 ? "elemento" : "elementos"}`,
    itemsShowing: (count: string, shown: number) => `${count}, mostrando ${shown}`,
    goalSpace: "Limpieza del disco",
    goalPrivacy: "Privacidad",
    goalDebloat: "Apps e inicio",
    goalSecurity: "Seguridad",
    goalSpeed: "Velocidad",
    goalGaming: "Juegos",
    goalStability: "Estabilidad",
    goalAll: "Ajustes generales",
    change: "Cambio",
    noChanges: "Todavía no se hizo ningún cambio",
    noChangesDetail: "Cuando apruebes un cambio, aparecerá aquí y, si se puede, podrás deshacerlo.",
    changesMade: "Cambios ya hechos",
    undone: "Deshecho",
    undoable: "Se puede deshacer",
    permanent: "Definitivo",
    pathMissing: "Esa ruta no existe",
    checkName: "Revisa que el nombre esté bien.",
    canDelete: (name: string) => `Puedes borrar lo que hay en ${name}`,
    dontDelete: (name: string) => `No borres ${name}`,
    checkFirst: (name: string) => `${name}: revisa antes de borrar`,
    changedToday: "cambió hoy",
    unchangedFor: (days: number) => `sin cambios hace ${days} días`,
    changedAgo: (days: number) => `cambió hace ${days} días`,
    takesUp: (size: string) => `ocupa ${size}`,
    others: "Otros",
    whatsInside: "Lo que hay dentro",
    otherFolders: "Otras carpetas",
    whatFills: (name: string) => `Lo que ocupa ${name}`,
    theDisk: "el disco",
    whereToFree: "Dónde puedes liberar espacio",
    frees: (size: string) => `Libera ${size}`,
    whatWillChange: "Lo que va a cambiar",
    keepsRecent: "conserva los archivos recientes",
    partInUse: "una parte está en uso",
    nothingToFree: "Nada que liberar",
    cleanupFrees: "Cuánto libera la limpieza",
    nothingDeletedYet: (size: string) => `${size} en total, todavía no se borró nada`,
    freesLower: (size: string) => `libera ${size}`,
    youRunScript: "tú ejecutas el script como administrador",
    refused: "no se puede hacer, queda fuera",
    stopsAtStartup: (label: string) => `${label} deja de abrirse al iniciar Windows`,
    remove: (label: string) => `Quitar ${label}`,
    changes: (n: number) => (n === 1 ? "1 cambio" : `${n} cambios`),
    doAndFree: (count: string, size: string) => `¿Hacer ${count} y liberar ${size}?`,
    doOnComputer: (count: string) => `¿Hacer ${count} en tu computadora?`,
    onlyList: "Solo se cambia lo que está en la lista. Tus documentos y archivos personales nunca se borran.",
    scriptNote: "Los elementos que necesitan administrador no se ejecutan ahora: se convierten en un script para que lo revises y ejecutes.",
    showingItems: (shown: number, total: number) => `Mostrando ${shown} de ${total} elementos.`,
  },
});

/** Nomes amigáveis para o que o agenticdisk encontra com mais frequência. */
const nameText = texts({
  en: {
    docker: "Docker data",
    wsl: "Linux disk (WSL)",
    huggingFace: "Hugging Face models",
    goModules: "Go modules",
    goBuild: "Go build cache",
    yarn: "Yarn cache",
    npm: "npm cache",
    pnpm: "pnpm cache",
    pip: "pip cache",
    cargo: "Cargo downloads",
    rustBuild: "Rust project builds",
    jsDependencies: "JavaScript project dependencies",
    playwright: "Playwright browsers",
    browserCache: "Browser cache",
    firefox: "Firefox cache",
    temp: "Temporary files",
    spotify: "Spotify cache",
    recycleBin: "Recycle Bin",
    electron: "App cache (VS Code, Discord, Slack, Teams)",
    gradle: "Gradle cache",
    windowsUpdate: "Already-downloaded Windows updates",
    deliveryOptimization: "Windows Delivery Optimization",
    nvidiaShader: "NVIDIA graphics cache",
    shader: "Graphics cache",
    steam: "Steam graphics cache",
    downloadsFolder: "Downloads folder",
    crashDumps: "Crash reports",
    thumbnails: "Windows thumbnails",
    venv: "Python virtual environments",
    conda: "Conda packages",
    nuget: "NuGet cache",
    maven: "Maven cache",
    visualStudio: "Visual Studio cache",
    android: "Android SDK files",
    unity: "Unity cache",
    windowsOld: "Old Windows installation",
    hibernation: "Hibernation file",
    logs: "Log files",
  },
  "pt-BR": {
    docker: "Dados do Docker",
    wsl: "Disco do Linux (WSL)",
    huggingFace: "Modelos do Hugging Face",
    goModules: "Módulos do Go",
    goBuild: "Cache de compilação do Go",
    yarn: "Cache do Yarn",
    npm: "Cache do npm",
    pnpm: "Cache do pnpm",
    pip: "Cache do pip",
    cargo: "Downloads do Cargo",
    rustBuild: "Compilações de projetos Rust",
    jsDependencies: "Dependências de projetos JavaScript",
    playwright: "Navegadores do Playwright",
    browserCache: "Cache dos navegadores",
    firefox: "Cache do Firefox",
    temp: "Arquivos temporários",
    spotify: "Cache do Spotify",
    recycleBin: "Lixeira",
    electron: "Cache de apps (VS Code, Discord, Slack, Teams)",
    gradle: "Cache do Gradle",
    windowsUpdate: "Atualizações do Windows já baixadas",
    deliveryOptimization: "Otimização de entrega do Windows",
    nvidiaShader: "Cache de gráficos da NVIDIA",
    shader: "Cache de gráficos",
    steam: "Cache de gráficos do Steam",
    downloadsFolder: "Pasta Downloads",
    crashDumps: "Relatórios de travamento",
    thumbnails: "Miniaturas do Windows",
    venv: "Ambientes virtuais do Python",
    conda: "Pacotes do Conda",
    nuget: "Cache do NuGet",
    maven: "Cache do Maven",
    visualStudio: "Cache do Visual Studio",
    android: "Arquivos do Android SDK",
    unity: "Cache do Unity",
    windowsOld: "Instalação antiga do Windows",
    hibernation: "Arquivo de hibernação",
    logs: "Arquivos de registro",
  },
  es: {
    docker: "Datos de Docker",
    wsl: "Disco de Linux (WSL)",
    huggingFace: "Modelos de Hugging Face",
    goModules: "Módulos de Go",
    goBuild: "Caché de compilación de Go",
    yarn: "Caché de Yarn",
    npm: "Caché de npm",
    pnpm: "Caché de pnpm",
    pip: "Caché de pip",
    cargo: "Descargas de Cargo",
    rustBuild: "Compilaciones de proyectos Rust",
    jsDependencies: "Dependencias de proyectos JavaScript",
    playwright: "Navegadores de Playwright",
    browserCache: "Caché de los navegadores",
    firefox: "Caché de Firefox",
    temp: "Archivos temporales",
    spotify: "Caché de Spotify",
    recycleBin: "Papelera de reciclaje",
    electron: "Caché de apps (VS Code, Discord, Slack, Teams)",
    gradle: "Caché de Gradle",
    windowsUpdate: "Actualizaciones de Windows ya descargadas",
    deliveryOptimization: "Optimización de distribución de Windows",
    nvidiaShader: "Caché de gráficos de NVIDIA",
    shader: "Caché de gráficos",
    steam: "Caché de gráficos de Steam",
    downloadsFolder: "Carpeta Descargas",
    crashDumps: "Informes de bloqueos",
    thumbnails: "Miniaturas de Windows",
    venv: "Entornos virtuales de Python",
    conda: "Paquetes de Conda",
    nuget: "Caché de NuGet",
    maven: "Caché de Maven",
    visualStudio: "Caché de Visual Studio",
    android: "Archivos del Android SDK",
    unity: "Caché de Unity",
    windowsOld: "Instalación anterior de Windows",
    hibernation: "Archivo de hibernación",
    logs: "Archivos de registro",
  },
});

/** Ajustes do Windows que os planos de privacidade, programas e segurança oferecem. */
const settingText = texts({
  en: {
    promotedApps: "Windows installs promoted apps on its own (Candy Crush, TikTok)",
    promotionalRecommendations: "Promotional recommendations in Start",
    suggestedApps: "Suggested apps and ads in Start",
    tipsNotifications: "Tips and suggestions notifications",
    activityHistory: "Activity history sent to Microsoft",
    telemetry: "Microsoft telemetry service",
    bing: "Start search sent to Bing",
    lockScreen: "Tips and ads on the lock screen",
    settingsApp: "Suggestions in the Settings app",
    feedback: "Windows feedback requests",
    inking: "Collection of what you write and type",
    advertisingId: "Advertising ID",
    location: "Location access allowed for all apps",
    driverBlocklist: "Vulnerable driver blocklist turned off",
    smartScreen: "SmartScreen turned off",
    firewall: "Windows Firewall turned off",
    realtime: "Real-time protection turned off",
    uac: "User Account Control turned off",
    gameMode: "Game Mode",
    gameDvr: "Background game recording",
    powerPlan: "Power plan",
    gpuScheduling: "Hardware-accelerated GPU scheduling",
    mouseAcceleration: "Mouse acceleration",
  },
  "pt-BR": {
    promotedApps: "Windows instala apps promovidos sozinho (Candy Crush, TikTok)",
    promotionalRecommendations: "Recomendações promocionais no Iniciar",
    suggestedApps: "Apps sugeridos e anúncios no Iniciar",
    tipsNotifications: "Notificações de dicas e sugestões",
    activityHistory: "Histórico de atividades enviado à Microsoft",
    telemetry: "Serviço de telemetria da Microsoft",
    bing: "Pesquisa do Iniciar enviada ao Bing",
    lockScreen: "Dicas e anúncios na tela de bloqueio",
    settingsApp: "Sugestões no app Configurações",
    feedback: "Pedidos de opinião do Windows",
    inking: "Coleta do que você escreve e digita",
    advertisingId: "Identificador de anúncios",
    location: "Acesso à localização liberado para todos os apps",
    driverBlocklist: "Bloqueio de drivers vulneráveis desligado",
    smartScreen: "SmartScreen desligado",
    firewall: "Firewall do Windows desligado",
    realtime: "Proteção em tempo real desligada",
    uac: "Controle de conta de usuário desligado",
    gameMode: "Modo de jogo",
    gameDvr: "Gravação de jogo em segundo plano",
    powerPlan: "Plano de energia",
    gpuScheduling: "Agendamento de GPU por hardware",
    mouseAcceleration: "Aceleração do mouse",
  },
  es: {
    promotedApps: "Windows instala apps promocionadas por su cuenta (Candy Crush, TikTok)",
    promotionalRecommendations: "Recomendaciones promocionales en Inicio",
    suggestedApps: "Apps sugeridas y anuncios en Inicio",
    tipsNotifications: "Notificaciones de consejos y sugerencias",
    activityHistory: "Historial de actividades enviado a Microsoft",
    telemetry: "Servicio de telemetría de Microsoft",
    bing: "Búsqueda de Inicio enviada a Bing",
    lockScreen: "Consejos y anuncios en la pantalla de bloqueo",
    settingsApp: "Sugerencias en la app Configuración",
    feedback: "Solicitudes de opinión de Windows",
    inking: "Recopilación de lo que escribes y tecleas",
    advertisingId: "Identificador de publicidad",
    location: "Acceso a la ubicación permitido para todas las apps",
    driverBlocklist: "Bloqueo de controladores vulnerables desactivado",
    smartScreen: "SmartScreen desactivado",
    firewall: "Firewall de Windows desactivado",
    realtime: "Protección en tiempo real desactivada",
    uac: "Control de cuentas de usuario desactivado",
    gameMode: "Modo de juego",
    gameDvr: "Grabación de juegos en segundo plano",
    powerPlan: "Plan de energía",
    gpuScheduling: "Programación de GPU acelerada por hardware",
    mouseAcceleration: "Aceleración del mouse",
  },
});

/** O que os códigos de tela azul mais comuns querem dizer, em uma frase. */
const stopText = texts({
  en: {
    driverFroze: "a driver froze the processor",
    driverPower: "a driver didn't respond while turning on or off",
    hardware: "hardware error (processor, memory or power)",
    ram: "a problem with the RAM",
    driverOrProgram: "a driver or system program failed",
    badMemoryAccess: "a driver accessed memory it shouldn't",
    memoryRead: "failed to read memory",
    systemDriver: "a system driver failed",
    essentialProcess: "an essential Windows process stopped",
    corruptedData: "a driver corrupted system data",
    gpu: "the graphics card stopped responding",
  },
  "pt-BR": {
    driverFroze: "um driver travou o processador",
    driverPower: "um driver não respondeu ao ligar ou desligar",
    hardware: "erro de hardware (processador, memória ou energia)",
    ram: "problema na memória RAM",
    driverOrProgram: "um driver ou programa do sistema falhou",
    badMemoryAccess: "um driver acessou memória que não podia",
    memoryRead: "falha ao ler a memória",
    systemDriver: "um driver do sistema falhou",
    essentialProcess: "um processo essencial do Windows parou",
    corruptedData: "um driver corrompeu dados do sistema",
    gpu: "a placa de vídeo parou de responder",
  },
  es: {
    driverFroze: "un controlador trabó el procesador",
    driverPower: "un controlador no respondió al encender o apagar",
    hardware: "error de hardware (procesador, memoria o energía)",
    ram: "problema en la memoria RAM",
    driverOrProgram: "falló un controlador o programa del sistema",
    badMemoryAccess: "un controlador accedió a memoria que no podía",
    memoryRead: "falla al leer la memoria",
    systemDriver: "falló un controlador del sistema",
    essentialProcess: "se detuvo un proceso esencial de Windows",
    corruptedData: "un controlador dañó datos del sistema",
    gpu: "la tarjeta de video dejó de responder",
  },
});

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object") : []);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** "58.9G", "915M", "392B" ou bytes inteiros (opção `bytes`) em GB. */
function toGb(v: unknown): number {
  if (typeof v === "number") return v / 1024 ** 3;
  const m = /^\s*([\d.]+)\s*([BKMGT])?/i.exec(str(v));
  if (!m) return 0;
  const power = { B: 0, K: 1, M: 2, G: 3, T: 4 }[(m[2] ?? "B").toUpperCase() as "B"] ?? 0;
  return (Number(m[1]) * 1024 ** power) / 1024 ** 3;
}

const size = (gb: number) => {
  if (gb >= 1) return `${gb.toLocaleString(locale(), { maximumFractionDigits: gb < 100 ? 1 : 0 })} GB`;
  const mb = gb * 1024;
  return mb >= 1 ? `${Math.round(mb).toLocaleString(locale())} MB` : t().lessThan1Mb;
};
const usedTone = (pct: number): Tone => (pct >= 90 ? "danger" : pct >= 75 ? "warning" : "success");

const names: [RegExp, keyof ReturnType<typeof nameText>][] = [
  [/docker/i, "docker"],
  [/wsl/i, "wsl"],
  [/hugging ?face/i, "huggingFace"],
  [/go module/i, "goModules"],
  [/go build/i, "goBuild"],
  [/yarn/i, "yarn"],
  [/npm package|npm cache/i, "npm"],
  [/pnpm/i, "pnpm"],
  [/pip /i, "pip"],
  [/cargo/i, "cargo"],
  [/rust build/i, "rustBuild"],
  [/node_modules|npm\/pnpm\/yarn dependencies/i, "jsDependencies"],
  [/playwright/i, "playwright"],
  [/chromium|browser .*cache/i, "browserCache"],
  [/firefox/i, "firefox"],
  [/temp files|temporary/i, "temp"],
  [/spotify/i, "spotify"],
  [/recycle bin/i, "recycleBin"],
  [/electron/i, "electron"],
  [/gradle/i, "gradle"],
  [/windows update/i, "windowsUpdate"],
  [/delivery optimization/i, "deliveryOptimization"],
  [/nvidia shader/i, "nvidiaShader"],
  [/amd shader|directx shader/i, "shader"],
  [/steam/i, "steam"],
  [/downloads folder/i, "downloadsFolder"],
  [/crash dump|memory dump/i, "crashDumps"],
  [/thumbnail/i, "thumbnails"],
  [/virtual ?env|venv/i, "venv"],
  [/conda/i, "conda"],
  [/nuget/i, "nuget"],
  [/maven/i, "maven"],
  [/visual studio/i, "visualStudio"],
  [/android/i, "android"],
  [/unity/i, "unity"],
  [/windows\.old|previous windows/i, "windowsOld"],
  [/hibernat/i, "hibernation"],
  [/log files|logs\b/i, "logs"],
];

const friendlyName = (title: string) => {
  const key = names.find(([re]) => re.test(title))?.[1];
  return key ? nameText()[key] : title;
};

const safetyLevels: Record<string, { badge: "safe" | "caution" | "manual"; tone: Tone }> = {
  safe: { badge: "safe", tone: "success" },
  caution: { badge: "caution", tone: "warning" },
  manual: { badge: "manual", tone: "neutral" },
};

const safety = (key: string): { badge: string; tone: Tone } | undefined => {
  const level = safetyLevels[key];
  return level && { badge: t()[level.badge], tone: level.tone };
};

const baseName = (path: string) => folderName(path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? path);

const day = (date: Date, month: "long" | "short") => date.toLocaleDateString(locale(), { day: "numeric", month });

function overview(r: Record<string, unknown>): Visual[] {
  const x = t();
  const sections = obj(r.sections);
  const system = obj(sections.system);
  const items: Extract<Visual, { type: "meters" }>["items"] = [];
  for (const v of arr(system.volumes)) {
    const used = Math.max(0, Math.min(100, 100 - num(v.free_pct)));
    items.push({ label: x.disk(str(v.mount).replace(/\\$/, "")), percent: used, caption: x.freeOf(size(toGb(v.free)), size(toGb(v.size))), tone: usedTone(used) });
  }
  const memory = obj(system.memory);
  if (memory.used_pct !== undefined) {
    const used = num(memory.used_pct);
    items.push({ label: x.memory, percent: used, caption: x.inTotal(size(toGb(memory.total))), tone: usedTone(used) });
  }
  const out: Visual[] = [];
  if (items.length) out.push({ type: "meters", title: str(system.cpu) || x.yourComputerNow, items });
  out.push(...stability(obj(sections.stability)));
  const cleanup = obj(sections.cleanup);
  const safe = toGb(cleanup.safe);
  const caution = toGb(cleanup.caution);
  if (safe + caution >= 0.5) {
    out.push({
      type: "breakdown",
      title: x.spaceToFree,
      caption: x.inTotal(size(safe + caution)),
      unit: "GB",
      segments: [
        { label: x.safeToClean, value: Math.round(safe * 10) / 10, tone: "success" },
        { label: x.needsYourDecision, value: Math.round(caution * 10) / 10, tone: "warning" },
      ].filter(s => s.value > 0) as Extract<Visual, { type: "breakdown" }>["segments"],
    });
  }
  return out;
}

function stability(s: Record<string, unknown>): Visual[] {
  if (s.bluescreens === undefined) return [];
  const x = t();
  const bsod = num(s.bluescreens);
  const unclean = num(s.unclean_restarts_without_bluescreen);
  const days = num(s.window_days) || 90;
  if (!bsod && !unclean) return [{ type: "verdict", tone: "success", title: x.noBlueScreens(days), detail: x.noCrashDetail }];
  const parts = [bsod ? x.blueScreens(bsod) : "", unclean ? x.unexpectedShutdowns(unclean) : ""].filter(Boolean);
  const last = str(arr(s.crashes)[0]?.date);
  const lastText = last ? x.lastBlueScreen(day(new Date(`${last}T12:00:00`), "long")) : "";
  return [{ type: "verdict", tone: bsod ? "danger" : "warning", title: x.problemsTitle(parts, days), detail: x.notNormal(lastText) }, ...crashMonths(s), ...bootFailures(s)];
}

/**
 * Uma área inspecionada: estabilidade tem quadros próprios; segurança mostra o antivírus; drivers mostra a idade dos
 * principais; o resto, os achados.
 */
function inspect(r: Record<string, unknown>): Visual[] {
  const sections = obj(r.sections);
  if (sections.stability) return stability(obj(sections.stability));
  const out: Visual[] = [];
  if (sections.security) out.push(...defender(obj(obj(sections.security).defender)));
  out.push(...findingsList(r));
  if (sections.drivers) out.push(...driverAges(obj(sections.drivers)));
  return out;
}

/** As classes de driver que a pessoa reconhece e costuma atualizar, na ordem em que importam. */
const driverClasses: Record<string, "display" | "net" | "media" | "bluetooth"> = { DISPLAY: "display", NET: "net", MEDIA: "media", BLUETOOTH: "bluetooth" };
const driverClassOrder = Object.keys(driverClasses);

/** Vídeo, rede, áudio e Bluetooth com versão e idade (só com `full`). Virtuais (VPN, Steam, Parsec) ficam de fora. */
function driverAges(d: Record<string, unknown>): Visual[] {
  const x = t();
  const now = Date.now();
  const virtual = /virtual|tunnel|tap-windows|vpn|streaming|emulat|wan miniport/i;
  const rows = arr(d.third_party)
    .filter(r => driverClasses[str(r.class)] && !virtual.test(str(r.device)))
    .map(r => ({ r, months: Math.floor((now - new Date(`${str(r.date)}T12:00:00`).getTime()) / (30.4 * 86_400_000)) }))
    .filter(({ months }) => Number.isFinite(months))
    .sort((a, b) => driverClassOrder.indexOf(str(a.r.class)) - driverClassOrder.indexOf(str(b.r.class)) || b.months - a.months)
    .slice(0, 6);
  if (!rows.length) return [];
  return [
    {
      type: "list",
      title: x.mainDrivers,
      caption: x.driversCaption,
      items: rows.map(({ r, months }) => ({
        label: `${x[driverClasses[str(r.class)]]}: ${str(r.device).replace(/\((R|TM)\)/g, "").replace(/\s+/g, " ").trim()}`,
        meta: x.driverAge(str(r.version), months),
        badge: months >= 12 ? x.old : x.recent,
        tone: months >= 24 ? "warning" : months >= 12 ? "neutral" : "success",
      })),
    },
  ];
}

function defender(d: Record<string, unknown>): Visual[] {
  if (d.antivirus === undefined) return [];
  const x = t();
  const on = d.antivirus === true && d.realtime === true;
  const scan = num(d.quick_scan_age_days);
  const sig = num(d.signature_age_days);
  const detail = [scan === 0 ? x.scanToday : x.lastScan(scan), sig <= 1 ? x.signaturesCurrent : x.signaturesAge(sig), d.tamper_protection ? x.tamperOn : ""].filter(Boolean).join(", ");
  return [{ type: "verdict", tone: on ? (sig > 7 ? "warning" : "success") : "danger", title: on ? x.antivirusOn : x.antivirusOff, detail: `${detail}.` }];
}

const severity: Record<string, { badge: "serious" | "warning" | "minor"; tone: Tone; rank: number }> = {
  critical: { badge: "serious", tone: "danger", rank: 0 },
  high: { badge: "serious", tone: "danger", rank: 1 },
  medium: { badge: "warning", tone: "warning", rank: 2 },
  low: { badge: "minor", tone: "neutral", rank: 3 },
};

function findingsList(r: Record<string, unknown>): Visual[] {
  const x = t();
  const rows = arr(r.findings)
    .filter(f => severity[str(f.severity)])
    .sort((a, b) => severity[str(a.severity)].rank - severity[str(b.severity)].rank)
    .slice(0, 6)
    .map(f => {
      const sev = severity[str(f.severity)];
      const gb = toGb(f.reclaim ?? f.size);
      return { label: describe(str(f.title)).label, meta: gb >= 0.1 ? size(gb) : undefined, badge: x[sev.badge], tone: sev.tone };
    });
  return rows.length ? [{ type: "list", title: x.whatIFound, items: rows }] : [];
}

const stopCodes: Record<string, keyof ReturnType<typeof stopText>> = {
  "0x133": "driverFroze",
  "0x9f": "driverPower",
  "0x124": "hardware",
  "0x1a": "ram",
  "0x3b": "driverOrProgram",
  "0xd1": "badMemoryAccess",
  "0xa": "badMemoryAccess",
  "0x50": "memoryRead",
  "0x7e": "systemDriver",
  "0xef": "essentialProcess",
  "0x139": "corruptedData",
  "0x116": "gpu",
  "0x119": "gpu",
};

/** Telas azuis por mês, do mês mais antigo da janela até o atual (meses sem nenhuma aparecem vazios). */
function crashMonths(s: Record<string, unknown>): Visual[] {
  const x = t();
  const dates = arr(s.crashes)
    .map(c => new Date(`${str(c.date)}T12:00:00`))
    .filter(d => !Number.isNaN(d.getTime()));
  if (dates.length < 2) return [];
  const now = new Date();
  const months = Math.max(1, Math.ceil((num(s.window_days) || 90) / 30));
  const items: Extract<Visual, { type: "bars" }>["items"] = [];
  for (let i = months; i >= 0; i--) {
    const m = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const value = dates.filter(d => d.getFullYear() === m.getFullYear() && d.getMonth() === m.getMonth()).length;
    items.push({ label: m.toLocaleDateString(locale(), { month: "short" }).replace(".", ""), value, tone: "danger" });
  }
  const codes = new Set(arr(s.crashes).map(c => str(c.code)));
  const only = [...codes][0];
  const known = stopCodes[only.toLowerCase()];
  const caption = codes.size === 1 ? x.sameError(known ? stopText()[known] : x.code(only)) : x.differentErrors(codes.size);
  return [{ type: "bars", title: x.blueScreensPerMonth, caption, items }];
}

/** Serviços que falharam ao iniciar: { nome: [vezes, "AAAA-MM-DD"] }. */
function bootFailures(s: Record<string, unknown>): Visual[] {
  const x = t();
  const entries = Object.entries(obj(s.boot_service_failures))
    .map(([name, v]) => ({ name: name.replace(/\(R\)|\(TM\)/g, "").replace(/\s+/g, " ").trim(), count: Array.isArray(v) ? num(v[0]) : 0, last: Array.isArray(v) ? str(v[1]) : "" }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
  if (!entries.length) return [];
  return [
    {
      type: "list",
      title: x.failingServices,
      items: entries.map(e => ({
        label: e.name,
        meta: [x.times(e.count), e.last ? x.lastOn(day(new Date(`${e.last}T12:00:00`), "short")) : ""].filter(Boolean).join(", "),
        tone: e.count >= 10 ? "warning" : "neutral",
      })),
    },
  ];
}

/** Uma ação do plano (ou um grupo, com `items` por pasta) vira uma linha com tamanho e quão seguro é. */
/** Ajustes do Windows que os planos de privacidade, programas e segurança oferecem. */
const settingNames: [RegExp, keyof ReturnType<typeof settingText>][] = [
  [/silently installs promoted|promoted apps/i, "promotedApps"],
  [/promotional recommendations/i, "promotionalRecommendations"],
  [/suggested apps|ads in start/i, "suggestedApps"],
  [/tips, tricks|suggestions notifications/i, "tipsNotifications"],
  [/activity history/i, "activityHistory"],
  [/telemetry|diagtrack/i, "telemetry"],
  [/bing/i, "bing"],
  [/lock screen/i, "lockScreen"],
  [/settings app/i, "settingsApp"],
  [/asks for feedback/i, "feedback"],
  [/inking|typing personalization/i, "inking"],
  [/advertising id/i, "advertisingId"],
  [/location access/i, "location"],
  [/vulnerable driver blocklist/i, "driverBlocklist"],
  [/smartscreen/i, "smartScreen"],
  [/firewall/i, "firewall"],
  [/real-?time protection/i, "realtime"],
  [/uac|user account control/i, "uac"],
  [/game mode/i, "gameMode"],
  [/game ?dvr|game bar capture|background recording/i, "gameDvr"],
  [/power plan|high performance/i, "powerPlan"],
  [/hardware-accelerated gpu|hags/i, "gpuScheduling"],
  [/mouse acceleration|enhance pointer/i, "mouseAcceleration"],
];

type Group = "settings" | "apps" | "startup" | "devices" | "drivers" | "other";

/** Nome amigável de uma ação de plano, e o grupo em que ela entra. */
function describe(title: string): { label: string; group: Group } {
  const x = t();
  const startup = /^Launches at sign-in:\s*(.+)$/i.exec(title);
  if (startup) return { label: programName(startup[1]), group: "startup" };
  const optional = /^Optional app:\s*\S+\s*\((.+)\)$/i.exec(title);
  if (optional) return { label: appName(optional[1]), group: "apps" };
  const bloat = /^(\d+) preinstalled apps nobody asked for/i.exec(title);
  if (bloat) return { label: x.bloatApps(bloat[1]), group: "apps" };
  const orphan = /^Driver service '(.+)' points to a file that no longer exists/i.exec(title);
  if (orphan) return { label: x.orphanDriver(orphan[1]), group: "drivers" };
  const gpuAge = /^(.+) driver is (\d+) months old/i.exec(title);
  if (gpuAge) return { label: x.gpuDriverAge(gpuAge[1], gpuAge[2]), group: "other" };
  const device = /^(.+?):\s*(device cannot start|not present or not working|.*\(code \d+\))/i.exec(title);
  if (device) return { label: device[1], group: "devices" };
  const bsod = /^(\d+) blue screens? in the last (\d+) days/i.exec(title);
  if (bsod) return { label: x.findBlueScreenCause(bsod[1], bsod[2]), group: "other" };
  const lowSpace = /^Volume (\S+?)\\? is low on space: ([\d.]+[KMGT]) free of ([\d.]+[KMGT])/i.exec(title);
  if (lowSpace) return { label: x.lowSpace(lowSpace[1], size(toGb(lowSpace[2])), size(toGb(lowSpace[3]))), group: "other" };
  const setting = settingNames.find(([re]) => re.test(title));
  if (setting) return { label: settingText()[setting[1]], group: "settings" };
  return { label: friendlyName(title), group: "other" };
}

/** Os ajustes do Windows ganham um título que diz o que fazer com eles, conforme o objetivo do plano. */
function groupTitle(goal: string, group: Group): string {
  const x = t();
  if (group === "other") return x.otherSuggestions;
  if (group !== "settings") return { apps: x.groupApps, startup: x.groupStartup, devices: x.groupDevices, drivers: x.groupDrivers }[group];
  return goal === "privacy" ? x.whatToTurnOff : goal === "security" ? x.whatToFix : goal === "gaming" ? x.gamingTweaks : x.groupSettings;
}

const groupOrder: Group[] = ["settings", "apps", "startup", "devices", "drivers", "other"];

const undoText = (undo: string) => {
  const x = t();
  return /journal/i.test(undo) ? x.canUndo : /reinstall/i.test(undo) ? x.canReinstall : /regenerat/i.test(undo) ? x.comesBack : "";
};

function planRow(a: Record<string, unknown>) {
  const x = t();
  const gb = toGb(a.reclaim ?? a.size);
  const s = safety(str(a.safety));
  const group = arr(a.items).length;
  const meta = [size(gb), group > 1 ? x.folders(group) : "", a.admin ? x.needsAdmin : ""].filter(Boolean).join(" · ");
  return { gb, row: { label: friendlyName(str(a.title)), meta, badge: s?.badge, tone: s?.tone } };
}

/** Avisos do plano que só a pessoa resolve, quando dizem algo concreto sobre este PC. */
function advice(r: Record<string, unknown>): Visual[] {
  const x = t();
  const out: Visual[] = [];
  for (const a of arr(r.advice)) {
    const title = str(a.title);
    const memory = /Memory is (\d+)% used \(([\d.]+G) of ([\d.]+G)\)/i.exec(title);
    if (memory) {
      const pct = Number(memory[1]);
      out.push({ type: "meters", title: x.memoryNow, items: [{ label: x.memoryInUse, percent: pct, caption: x.ofTotal(size(toGb(memory[2])), size(toGb(memory[3]))), tone: usedTone(pct) }] });
      continue;
    }
    const driver = /^(.+?) driver is (\d+) months old/i.exec(title);
    if (driver) {
      out.push({ type: "verdict", tone: "warning", title: x.staleGpuDriver(driver[2]), detail: x.staleGpuDriverDetail(driver[1].replace(/\(TM\)|\(R\)/g, "").trim()) });
      continue;
    }
    const services = /^(\d+) services failed/i.exec(title);
    if (services) out.push({ type: "verdict", tone: "warning", title: x.servicesFailed(services[1]), detail: x.servicesFailedDetail });
  }
  return out;
}

function plan(r: Record<string, unknown>): Visual[] {
  const x = t();
  const actions = arr(r.actions);
  const goal = str(r.goal);
  if (goal && goal !== "space") return goalPlan(r, actions);
  if (!actions.length) return [];
  const rows = actions.map(planRow).sort((a, b) => b.gb - a.gb);
  const shown = rows.slice(0, 8);
  const summary = obj(r.summary);
  const total = toGb(summary.total_reclaim_if_all_approved) || rows.reduce((sum, row) => sum + row.gb, 0);
  const safeTotal = toGb(summary.safe_batch_reclaim);
  const caption = [x.inTotal(size(total)), safeTotal ? x.safeAmount(size(safeTotal)) : "", rows.length > shown.length ? x.showingOf(shown.length, rows.length) : ""].filter(Boolean).join(" · ");
  return [{ type: "list", title: x.whatToFree, caption, items: shown.map(row => row.row) }];
}

/** Planos sem espaço em disco (privacidade, programas, segurança, velocidade, jogos): uma lista por tipo de ajuste. */
function goalPlan(r: Record<string, unknown>, actions: Record<string, unknown>[]): Visual[] {
  const x = t();
  const out: Visual[] = [...advice(r)];
  if (!actions.length) {
    if (str(r.goal) === "security") out.push({ type: "verdict", tone: "success", title: x.nothingToFix, detail: x.nothingToFixDetail });
    return out;
  }
  type Row = Extract<Visual, { type: "list" }>["items"][number] & { parts: string[] };
  const groups = new Map<Group, Row[]>();
  for (const a of actions) {
    const { label, group } = describe(str(a.title));
    const s = safety(str(a.safety));
    const parts = [undoText(str(a.undo)), a.admin ? x.needsAdmin : ""].filter(Boolean);
    const items = groups.get(group) ?? [];
    items.push({ label, parts, badge: s?.badge, tone: s?.tone });
    groups.set(group, items);
  }
  for (const group of groupOrder) {
    const items = groups.get(group);
    if (!items?.length) continue;
    // O que vale para todas as linhas ("dá para desfazer") sai das linhas e vai para a legenda.
    const shared = items[0].parts.filter(part => items.every(i => i.parts.includes(part)));
    const rows = items.map(({ parts, ...row }) => {
      const own = parts.filter(part => !shared.includes(part)).join(" · ");
      return { ...row, meta: own ? own[0].toUpperCase() + own.slice(1) : undefined };
    });
    const shown = rows.slice(0, 6);
    const count = x.items(items.length);
    const caption = [items.length > shown.length ? x.itemsShowing(count, shown.length) : count, ...shared].join(" · ");
    out.push({ type: "list", title: groupTitle(str(r.goal), group), caption, items: shown });
  }
  return out;
}

const goalNames: Record<string, "goalSpace" | "goalPrivacy" | "goalDebloat" | "goalSecurity" | "goalSpeed" | "goalGaming" | "goalStability" | "goalAll"> = {
  space: "goalSpace",
  privacy: "goalPrivacy",
  debloat: "goalDebloat",
  security: "goalSecurity",
  speed: "goalSpeed",
  gaming: "goalGaming",
  stability: "goalStability",
  all: "goalAll",
};

function history(r: Record<string, unknown>): Visual[] {
  const x = t();
  const runs = arr(r.runs).slice(0, 8);
  if (!runs.length) return [{ type: "verdict", tone: "neutral", title: x.noChanges, detail: x.noChangesDetail }];
  return [
    {
      type: "list",
      title: x.changesMade,
      items: runs.map(run => {
        const goalKey = goalNames[str(run.plan).split("-")[0]];
        const goal = goalKey ? x[goalKey] : x.change;
        const when = day(new Date(num(run.created) * 1000), "short");
        const count = Array.isArray(run.actions) ? run.actions.length : 0;
        const state: { badge: string; tone: Tone } = run.undone ? { badge: x.undone, tone: "neutral" } : run.undoable ? { badge: x.undoable, tone: "success" } : { badge: x.permanent, tone: "neutral" };
        return { label: goal, meta: `${when} · ${x.items(count)}`, ...state };
      }),
    },
  ];
}

function explain(r: Record<string, unknown>): Visual[] {
  const x = t();
  if (r.exists === false) return [{ type: "verdict", tone: "neutral", title: x.pathMissing, detail: x.checkName }];
  const verdict = str(r.verdict);
  const rule = obj(r.rule);
  const name = baseName(str(r.path));
  const gb = toGb(r.size);
  const idle = num(r.idle_days);
  const tone: Tone = r.protected || /protected|never|do not/i.test(verdict) ? "danger" : /safe/i.test(verdict) ? "success" : "warning";
  const title = tone === "success" ? x.canDelete(name) : tone === "danger" ? x.dontDelete(name) : x.checkFirst(name);
  const what = rule.what ? friendlyName(str(rule.what)) : "";
  const used = idle === 0 ? x.changedToday : idle > 30 ? x.unchangedFor(idle) : x.changedAgo(idle);
  const detail = [what && what !== str(rule.what) ? what : "", gb ? x.takesUp(size(gb)) : "", used].filter(Boolean).join(" · ");
  const out: Visual[] = [{ type: "verdict", tone, title, detail: detail ? detail[0].toUpperCase() + detail.slice(1) : verdict }];
  const largest = arr(r.largest)
    .map(c => ({ label: baseName(str(c.path)), value: Math.round(toGb(c.size) * 10) / 10 }))
    .filter(c => c.value >= 0.05)
    .slice(0, 5);
  if (largest.length >= 2) {
    // As porcentagens contam a pasta inteira: o que não está entre as maiores entra como "Outros".
    const rest = Math.round((gb - largest.reduce((sum, c) => sum + c.value, 0)) * 10) / 10;
    const segments: Extract<Visual, { type: "breakdown" }>["segments"] = largest.map(c => ({ label: c.label, value: c.value, tone: "accent" }));
    if (rest >= 0.1) segments.push({ label: x.others, value: rest, tone: "neutral" });
    out.push({ type: "breakdown", title: x.whatsInside, caption: x.inTotal(size(gb)), unit: "GB", segments });
  }
  return out;
}

function disk(r: Record<string, unknown>): Visual[] {
  const x = t();
  const section = obj(obj(r.sections).disk);
  const tree = obj(section.tree);
  const out: Visual[] = [];
  const subs = arr(tree.sub)
    .map(s => ({ label: baseName(str(s.path)), value: toGb(s.size) }))
    .filter(s => s.value >= 0.05)
    .sort((a, b) => b.value - a.value);
  if (subs.length) {
    const top = subs.slice(0, 6);
    const rest = subs.slice(6).reduce((sum, s) => sum + s.value, 0);
    const segments: Extract<Visual, { type: "breakdown" }>["segments"] = top.map(s => ({ label: s.label, value: Math.round(s.value * 10) / 10, tone: "accent" }));
    if (rest >= 0.1) segments.push({ label: x.otherFolders, value: Math.round(rest * 10) / 10, tone: "neutral" });
    out.push({ type: "breakdown", title: x.whatFills(baseName(str(section.root || tree.path)) || x.theDisk), caption: x.inTotal(size(toGb(section.size ?? tree.size))), unit: "GB", segments });
  }
  const findings = arr(r.findings)
    .map(f => {
      const gb = toGb(f.reclaim ?? f.size);
      const s = safety(str(obj(f.fix).safety));
      return { gb, row: { label: friendlyName(str(f.title)), meta: size(gb), badge: s?.badge, tone: s?.tone } };
    })
    .filter(f => f.gb >= 0.1)
    .sort((a, b) => b.gb - a.gb)
    .slice(0, 6);
  if (findings.length) out.push({ type: "list", title: x.whereToFree, items: findings.map(f => f.row) });
  return out;
}

/** Quanto uma linha da prévia libera: o que a limpeza mediu (`freed`) ou o tamanho da pasta de compilação. */
const previewGb = (p: Record<string, unknown>) => {
  const detail = obj(p.detail);
  return toGb(detail.freed ?? detail.size ?? p.reclaim ?? p.size);
};

function preview(r: Record<string, unknown>): Visual[] {
  const x = t();
  const items = arr(r.preview);
  if (!items.length) return [];
  const rows = items.map(p => {
    const gb = previewGb(p);
    const s = safety(str(p.safety));
    return { gb, row: { label: describe(str(p.title)).label, meta: gb ? x.frees(size(gb)) : undefined, badge: s?.badge, tone: s?.tone } };
  });
  const total = rows.reduce((sum, row) => sum + row.gb, 0);
  return [{ type: "list", title: x.whatWillChange, caption: total ? x.inTotal(size(total)) : undefined, items: rows.map(row => row.row) }];
}

/** pc_clean_preview: o que esvaziar cada pasta conhecida liberaria, sem apagar nada. */
function cleanPreview(r: Record<string, unknown>): Visual[] {
  const x = t();
  const report = obj(r.result);
  const rows = arr(report.items)
    .map(i => {
      const gb = toGb(i.freed);
      const notes = [i.kept ? x.keepsRecent : "", i.skipped ? x.partInUse : ""].filter(Boolean).join(" · ");
      return { gb, row: { label: baseName(str(i.path)) || str(i.rule), meta: [gb ? x.frees(size(gb)) : x.nothingToFree, notes].filter(Boolean).join(" · ") } };
    })
    .sort((a, b) => b.gb - a.gb)
    .slice(0, 8);
  if (!rows.length) return [];
  const total = toGb(report.freed) || rows.reduce((sum, row) => sum + row.gb, 0);
  return [{ type: "list", title: x.cleanupFrees, caption: total ? x.nothingDeletedYet(size(total)) : undefined, items: rows.map(row => row.row) }];
}

/**
 * O pedido de confirmação de um pc_apply, no idioma do app, montado das linhas da prévia daquele token. O texto
 * original do agenticdisk (`confirm`, em inglês) continua no resultado da prévia, no detalhe técnico do passo.
 */
export function previewApproval(r: Record<string, unknown>): { title: string; detail: string; items: { label: string; meta?: string }[] } | null {
  const x = t();
  const lines = arr(r.preview);
  if (!lines.length) return null;
  let total = 0;
  let script = false;
  const items = lines.slice(0, 20).map(p => {
    const gb = previewGb(p);
    total += gb;
    const byUser = /script/i.test(str(p.runs));
    script ||= byUser;
    const parts = [
      gb ? x.freesLower(size(gb)) : "",
      safety(str(p.safety))?.badge.toLowerCase() ?? "",
      consentNote(str(p.consent)),
      byUser ? x.youRunScript : "",
      obj(p.detail).refused ? x.refused : "",
    ].filter(Boolean);
    const meta = parts.join(" · ");
    const { label, group } = describe(str(p.title));
    // O nome sozinho ("Discord") não diz o que vai acontecer com ele.
    const action = group === "startup" ? x.stopsAtStartup(label) : group === "apps" ? x.remove(label) : label;
    return { label: action, meta: meta ? meta[0].toUpperCase() + meta.slice(1) : undefined };
  });
  const count = x.changes(lines.length);
  const title = total >= 0.01 ? x.doAndFree(count, size(total)) : x.doOnComputer(count);
  const detail = [x.onlyList, script ? x.scriptNote : "", lines.length > items.length ? x.showingItems(items.length, lines.length) : ""].filter(Boolean).join(" ");
  return { title, detail, items };
}
