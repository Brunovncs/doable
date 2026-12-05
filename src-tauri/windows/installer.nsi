; Instalador do OpenDoo para Windows. Parte do modelo do Tauri (tauri-cli 2.12.4, crates/tauri-bundler/src/bundle/
; windows/nsis/installer.nsi), que o Tauri preenche e compila com o NSIS. Mudanças em relação a ele, no estilo dos
; instaladores do Ciranda e do OpenController:
;
;   - instala o programa para o computador todo em C:\Program Files\OpenDoo (pede administrador); os dados continuam
;     por usuário em %LOCALAPPDATA%\app.opendoo.desktop. Uma instalação que já existe é atualizada no lugar, sem
;     perguntar a pasta nem oferecer "desinstalar antes", e uma antiga por usuário (a v0.1.0) é removida e trocada;
;   - a última tela pergunta se adiciona o OpenDoo ao menu Iniciar e à área de trabalho, e se abre o app. Reinstalar
;     respeita a escolha nova: o atalho desmarcado sai;
;   - o desinstalador pergunta o que fazer com os dados, numa tela com as duas opções explicadas;
;   - textos revisados em PortugueseBR.nsh e English.nsh;
;   - visual próprio (opendoo-ui.nsh): uma janela pequena, escura e sem moldura, com a tecla do OpenDoo, que aperta sem
;     parar enquanto instala, com uma barra fina embaixo, no lugar das telas do assistente. O desinstalador continua
;     com elas.
;
; O updater do app roda este mesmo instalador com /P /R /UPDATE: sem telas, sem mexer nos atalhos, e abre o app de
; novo no fim. Essas opções de linha de comando são as do modelo e precisam continuar funcionando.

Unicode true
ManifestDPIAware true
ManifestDPIAwareness PerMonitorV2

!if "{{compression}}" == "none"
  SetCompress off
!else
  SetCompressor /SOLID "{{compression}}"
!endif

{{#if signed_plugins_path}}
!addplugindir "{{signed_plugins_path}}"
{{/if}}

!include MUI2.nsh
!include FileFunc.nsh
!include x64.nsh
!include WordFunc.nsh
!include nsDialogs.nsh
!include "utils.nsh"
!include "FileAssociation.nsh"
!include "Win\COM.nsh"
!include "Win\Propkey.nsh"
!include "Win\RestartManager.nsh"

!define WEBVIEW2APPGUID "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"

!define MANUFACTURER "{{manufacturer}}"
!define PRODUCTNAME "{{product_name}}"
!define VERSION "{{version}}"
!define VERSIONWITHBUILD "{{version_with_build}}"
!define HOMEPAGE "{{homepage}}"
!define INSTALLMODE "{{install_mode}}"
!define LICENSE "{{license}}"
!define INSTALLERICON "{{installer_icon}}"
!define HEADERIMAGE "{{header_image}}"
!define UNINSTALLERICON "{{uninstaller_icon}}"
!define UNINSTALLERHEADERIMAGE "{{uninstaller_header_image}}"
!define MAINBINARYNAME "{{main_binary_name}}"
!define MAINBINARYSRCPATH "{{main_binary_path}}"
!define BUNDLEID "{{bundle_id}}"
!define COPYRIGHT "{{copyright}}"
!define OUTFILE "{{out_file}}"
!define ARCH "{{arch}}"
!define ADDITIONALPLUGINSPATH "{{additional_plugins_path}}"
!define ALLOWDOWNGRADES "{{allow_downgrades}}"
!define DISPLAYLANGUAGESELECTOR "{{display_language_selector}}"
!define INSTALLWEBVIEW2MODE "{{install_webview2_mode}}"
!define WEBVIEW2INSTALLERARGS "{{webview2_installer_args}}"
!define WEBVIEW2BOOTSTRAPPERPATH "{{webview2_bootstrapper_path}}"
!define WEBVIEW2INSTALLERPATH "{{webview2_installer_path}}"
!define MINIMUMWEBVIEW2VERSION "{{minimum_webview2_version}}"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PRODUCTNAME}"
!define MANUKEY "Software\${MANUFACTURER}"
!define MANUPRODUCTKEY "${MANUKEY}\${PRODUCTNAME}"
!define UNINSTALLERSIGNCOMMAND "{{uninstaller_sign_cmd}}"
!define ESTIMATEDSIZE "{{estimated_size}}"

; Onde ficam os atalhos: direto em Programas, como o Tauri faz sem pasta configurada. Com SetContext (perMachine)
; são os de todos os usuários; com SetShellVarContext current, os do usuário, onde a v0.1.0 os criou.
!define STARTMENULINK "$SMPROGRAMS\${PRODUCTNAME}.lnk"
!define DESKTOPLINK "$DESKTOP\${PRODUCTNAME}.lnk"

; O nome do app até a 0.3.0. Uma instalação do Doable é trocada por esta (RemoveLegacyInstall); os dados mudam de
; pasta quando o OpenDoo abre (src-tauri/src/legacy.rs).
!define LEGACYNAME "Doable"
!define LEGACYUNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${LEGACYNAME}"
!define LEGACYMANUKEY "Software\${LEGACYNAME}"
!define LEGACYPRODUCTKEY "${LEGACYMANUKEY}\${LEGACYNAME}"

!if "${INSTALLMODE}" != "perMachine"
  !error "Este modelo instala para o computador todo (bundle > windows > nsis > installMode = perMachine)."
!endif

Var PassiveMode
Var UpdateMode
Var NoShortcutMode
; 1 quando o OpenDoo já estava instalado: atualiza no lugar, e a última tela começa com os atalhos que existem.
Var Installed
; Instalação antiga só para o usuário (HKCU), que esta substitui: desinstalador, pasta e executável dela, e quais
; atalhos ela tinha, para recriá-los na instalação nova.
Var PerUserUninstaller
Var PerUserDir
Var PerUserBinary
Var HadStartMenu
Var HadDesktop
Var Migrated
; O Doable instalado para o computador todo, que esta instalação substitui: desinstalador e pasta.
Var LegacyUninstaller
Var LegacyDir

; O registro guarda caminhos entre aspas.
!macro Unquote VAR
  StrCpy $R9 ${VAR} 1
  ${If} $R9 == '"'
    StrCpy ${VAR} ${VAR} -1 1
  ${EndIf}
!macroend

; As telas do instalador: bundle > windows > nsis > installerHooks aponta para windows/opendoo-ui.nsh. Entra aqui, e não
; no começo como no modelo do Tauri, porque usa os !define e as variáveis acima.
!include "{{installer_hooks}}"

Name "${PRODUCTNAME}"
Caption "$(welcomeTitle)"
BrandingText "${PRODUCTNAME} ${VERSION}"
OutFile "${OUTFILE}"
; Terminada a instalação, a tela final aparece sozinha.
AutoCloseWindow true

; Só um marcador; a pasta de verdade é decidida em .onInit.
!define PLACEHOLDER_INSTALL_DIR "placeholder\${PRODUCTNAME}"
InstallDir "${PLACEHOLDER_INSTALL_DIR}"

VIProductVersion "${VERSIONWITHBUILD}"
VIAddVersionKey "ProductName" "${PRODUCTNAME}"
VIAddVersionKey "FileDescription" "${PRODUCTNAME}"
VIAddVersionKey "LegalCopyright" "${COPYRIGHT}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"

!addplugindir "${ADDITIONALPLUGINSPATH}"

!if "${UNINSTALLERSIGNCOMMAND}" != ""
  !uninstfinalize '${UNINSTALLERSIGNCOMMAND}'
!endif

RequestExecutionLevel admin

!if "${INSTALLERICON}" != ""
  !define MUI_ICON "${INSTALLERICON}"
!endif
!define MUI_CUSTOMFUNCTION_GUIINIT UiGuiInit
!if "${HEADERIMAGE}" != ""
  !define MUI_HEADERIMAGE
  !define MUI_HEADERIMAGE_BITMAP "${HEADERIMAGE}"
!endif
; O desinstalador usa o ícone do app, não o disco vermelho padrão do NSIS.
!if "${UNINSTALLERICON}" != ""
  !define MUI_UNICON "${UNINSTALLERICON}"
!else if "${INSTALLERICON}" != ""
  !define MUI_UNICON "${INSTALLERICON}"
!endif

!define MUI_LANGDLL_REGISTRY_ROOT "HKCU"
!define MUI_LANGDLL_REGISTRY_KEY "${MANUPRODUCTKEY}"
!define MUI_LANGDLL_REGISTRY_VALUENAME "Installer Language"

; Telas do instalador (opendoo-ui.nsh). Sem licença: este modelo não tem tela para ela.
!if "${LICENSE}" != ""
  !error "Este modelo não mostra licença no instalador (bundle > licenseFile)."
!endif

; 0. Idioma: inglês, português ou espanhol
Page custom UiLanguage UiLanguageLeave
; 1. Instalar: nome e, na primeira instalação, a pasta; a versão no canto
Page custom UiWelcome
; 2. Instalando: a tecla e a barra
Page instfiles "" UiInstShow UiInstLeave
; 3. Pronto: atalhos e abrir o app. As três caixas são lidas juntas em UiFinishLeave, na ordem certa: atalhos
;    primeiro, app depois.
Page custom UiFinish UiFinishLeave

; Sem telas (/P, que o updater usa) as telas 0, 1 e 3 não aparecem; a 2 aparece, com a tecla.
Function UiSkipPage
  ${IfThen} $PassiveMode = 1 ${|} Abort ${|}
FunctionEnd

; Reinstalando, as caixas mostram os atalhos que já existem; na primeira vez, as três vêm marcadas.
Function UiFinishDefaults
  ${If} $Installed = 1
    ${IfNot} ${FileExists} "${STARTMENULINK}"
      StrCpy $UiStartMenuOn 0
    ${EndIf}
    ${IfNot} ${FileExists} "${DESKTOPLINK}"
      StrCpy $UiDesktopOn 0
    ${EndIf}
  ${ElseIf} $Migrated = 1
    ${IfThen} $HadStartMenu <> 1 ${|} StrCpy $UiStartMenuOn 0 ${|}
    ${IfThen} $HadDesktop <> 1 ${|} StrCpy $UiDesktopOn 0 ${|}
  ${EndIf}
FunctionEnd

Function UiFinishLeave
  ${If} $UiStartMenuOn = 1
    Call CreateStartMenuShortcut
  ${Else}
    Call RemoveStartMenuShortcut
  ${EndIf}

  ${If} $UiDesktopOn = 1
    Call CreateDesktopShortcut
  ${Else}
    Call RemoveDesktopShortcut
  ${EndIf}

  ${If} $UiLaunchOn = 1
    Call RunMainBinary
  ${EndIf}
FunctionEnd

Function RunMainBinary
  nsis_tauri_utils::RunAsUser "$INSTDIR\${MAINBINARYNAME}.exe" ""
FunctionEnd

; Telas do desinstalador
; 1. O que fazer com os dados. É a tela de confirmação: o botão dela diz "Desinstalar".
Var KeepDataRadio
Var DeleteDataRadio
Var DeleteAppDataCheckboxState
UninstPage custom un.DataPage un.DataPageLeave

Function un.DataPage
  ${If} $PassiveMode = 1
  ${OrIf} $UpdateMode = 1
    Abort
  ${EndIf}

  !insertmacro MUI_HEADER_TEXT "$(uninstallTitle)" "$(uninstallSubtitle)"
  nsDialogs::Create 1018
  Pop $0
  ${IfThen} $(^RTL) = 1 ${|} nsDialogs::SetRTL $(^RTL) ${|}

  ${NSD_CreateLabel} 0 0 100% 12u "$(dataAsk)"
  Pop $1
  CreateFont $2 "$(^Font)" "$(^FontSize)" "700"
  SendMessage $1 ${WM_SETFONT} $2 1

  ; Os dados são do usuário: o caminho no texto de "Remover tudo" é o $LOCALAPPDATA dele, não o de todos.
  SetShellVarContext current

  ${NSD_CreateRadioButton} 0 22u 100% 10u "$(dataKeep)"
  Pop $KeepDataRadio
  ${NSD_CreateLabel} 13u 34u -13u 24u "$(dataKeepNote)"
  Pop $1

  ${NSD_CreateRadioButton} 0 66u 100% 10u "$(dataDelete)"
  Pop $DeleteDataRadio
  ${NSD_CreateLabel} 13u 78u -13u 32u "$(dataDeleteNote)"
  Pop $1
  SetShellVarContext all

  ${If} $DeleteAppDataCheckboxState = ${BST_CHECKED}
    ${NSD_Check} $DeleteDataRadio
  ${Else}
    ${NSD_Check} $KeepDataRadio
  ${EndIf}
  ${NSD_SetFocus} $KeepDataRadio

  GetDlgItem $1 $HWNDPARENT 1
  SendMessage $1 ${WM_SETTEXT} 0 "STR:$(uninstallButton)"

  nsDialogs::Show
FunctionEnd

Function un.DataPageLeave
  ${NSD_GetState} $DeleteDataRadio $DeleteAppDataCheckboxState
FunctionEnd

; 2. Desinstalação
!define MUI_PAGE_HEADER_TEXT "$(uninstallingTitle)"
!define MUI_PAGE_HEADER_SUBTEXT "$(uninstallingSubtitle)"
!define MUI_INSTFILESPAGE_FINISHHEADER_TEXT "$(uninstalledTitle)"
!define MUI_INSTFILESPAGE_FINISHHEADER_SUBTEXT "$(uninstalledSubtitle)"
!insertmacro MUI_UNPAGE_INSTFILES

; Idiomas
{{#each languages}}
!insertmacro MUI_LANGUAGE "{{this}}"
{{/each}}
!insertmacro MUI_RESERVEFILE_LANGDLL
{{#each language_files}}
  !include "{{this}}"
{{/each}}

Function .onInit
  ${GetOptions} $CMDLINE "/P" $PassiveMode
  ${IfNot} ${Errors}
    StrCpy $PassiveMode 1
  ${EndIf}

  ${GetOptions} $CMDLINE "/NS" $NoShortcutMode
  ${IfNot} ${Errors}
    StrCpy $NoShortcutMode 1
  ${EndIf}

  ${GetOptions} $CMDLINE "/UPDATE" $UpdateMode
  ${IfNot} ${Errors}
    StrCpy $UpdateMode 1
  ${EndIf}

  ; Idioma: o escolhido na tela de idioma (/LANGID=, quando ela abriu o instalador de novo), senão o da última
  ; instalação, senão inglês. O idioma do Windows não entra.
  ${GetOptions} $CMDLINE "/LANGID=" $0
  ${If} ${Errors}
    ReadRegStr $0 HKCU "${MANUPRODUCTKEY}" "Installer Language"
    ${If} $0 == ""
      ReadRegStr $0 HKCU "${LEGACYPRODUCTKEY}" "Installer Language"
    ${EndIf}
  ${Else}
    StrCpy $UiRelaunched 1
  ${EndIf}
  ${If} $0 = 1046
  ${OrIf} $0 = 1034
    StrCpy $LANGUAGE $0
  ${Else}
    StrCpy $LANGUAGE 1033
  ${EndIf}

  !insertmacro SetContext

  StrCpy $Installed 0
  ReadRegStr $R0 SHCTX "${UNINSTKEY}" "UninstallString"
  ${If} $R0 != ""
    StrCpy $Installed 1
  ${EndIf}

  StrCpy $Migrated 0
  ; A v0.1.0 ainda se chamava Doable.
  StrCpy $R1 "${UNINSTKEY}"
  ReadRegStr $PerUserUninstaller HKCU $R1 "UninstallString"
  ${If} $PerUserUninstaller == ""
    StrCpy $R1 "${LEGACYUNINSTKEY}"
    ReadRegStr $PerUserUninstaller HKCU $R1 "UninstallString"
  ${EndIf}
  ${If} $PerUserUninstaller != ""
    ReadRegStr $PerUserDir HKCU $R1 "InstallLocation"
    ReadRegStr $PerUserBinary HKCU $R1 "MainBinaryName"
    !insertmacro Unquote $PerUserUninstaller
    !insertmacro Unquote $PerUserDir
    ${If} $PerUserDir == ""
      ${GetParent} $PerUserUninstaller $PerUserDir
    ${EndIf}
    ${If} $PerUserBinary == ""
      StrCpy $PerUserBinary "app.exe"
    ${EndIf}
  ${EndIf}

  ReadRegStr $LegacyUninstaller SHCTX "${LEGACYUNINSTKEY}" "UninstallString"
  ${If} $LegacyUninstaller != ""
    ReadRegStr $LegacyDir SHCTX "${LEGACYUNINSTKEY}" "InstallLocation"
    !insertmacro Unquote $LegacyUninstaller
    !insertmacro Unquote $LegacyDir
    ${If} $LegacyDir == ""
      ${GetParent} $LegacyUninstaller $LegacyDir
    ${EndIf}
  ${EndIf}

  ; /D=pasta na linha de comando vale mais que tudo; sem ela, a pasta da instalação anterior, e na primeira vez
  ; C:\Program Files\OpenDoo (o OpenDoo é 64 bits; Program Files (x86) é para programas de 32).
  ${If} $INSTDIR == "${PLACEHOLDER_INSTALL_DIR}"
    StrCpy $INSTDIR "$PROGRAMFILES64\${PRODUCTNAME}"
    Call RestorePreviousInstallLocation
    ; Vindo do Doable: ao lado de onde ele estava (C:\Program Files\Doable vira C:\Program Files\OpenDoo).
    ${If} $Installed = 0
    ${AndIf} $LegacyDir != ""
      ${GetParent} $LegacyDir $R0
      StrCpy $INSTDIR "$R0\${PRODUCTNAME}"
    ${EndIf}
  ${EndIf}

  ; Sem telas não dá para perguntar: com versões anteriores desligadas, uma instalação silenciosa mais velha para.
  !if "${ALLOWDOWNGRADES}" == "false"
  ${If} ${Silent}
  ${OrIf} $PassiveMode = 1
  ${OrIf} $UpdateMode = 1
    ReadRegStr $R0 SHCTX "${UNINSTKEY}" "DisplayVersion"
    nsis_tauri_utils::SemverCompare "${VERSION}" $R0
    Pop $R0
    ${If} $R0 = -1
      ${If} ${Silent}
        System::Call 'kernel32::AttachConsole(i -1)i.r0'
        ${If} $0 <> 0
          System::Call 'kernel32::GetStdHandle(i -11)i.r0'
          System::call 'kernel32::SetConsoleTextAttribute(i r0, i 0x0004)'
          FileWrite $0 "$(silentDowngrades)"
        ${EndIf}
      ${Else}
        MessageBox MB_ICONSTOP "$(silentDowngrades)"
      ${EndIf}
      Abort
    ${EndIf}
  ${EndIf}
  !endif
FunctionEnd

Section WebView2
  ${If} ${RunningX64}
    ReadRegStr $4 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\${WEBVIEW2APPGUID}" "pv"
  ${Else}
    ReadRegStr $4 HKLM "SOFTWARE\Microsoft\EdgeUpdate\Clients\${WEBVIEW2APPGUID}" "pv"
  ${EndIf}
  ${If} $4 == ""
    ReadRegStr $4 HKCU "SOFTWARE\Microsoft\EdgeUpdate\Clients\${WEBVIEW2APPGUID}" "pv"
  ${EndIf}

  ${If} $4 == ""
    ${If} $UpdateMode <> 1
      !if "${INSTALLWEBVIEW2MODE}" == "downloadBootstrapper"
        Delete "$TEMP\MicrosoftEdgeWebview2Setup.exe"
        DetailPrint "$(webview2Downloading)"
        NSISdl::download "https://go.microsoft.com/fwlink/p/?LinkId=2124703" "$TEMP\MicrosoftEdgeWebview2Setup.exe"
        Pop $0
        ${If} $0 == "success"
          DetailPrint "$(webview2DownloadSuccess)"
        ${Else}
          DetailPrint "$(webview2DownloadError)"
          Abort "$(webview2AbortError)"
        ${EndIf}
        StrCpy $6 "$TEMP\MicrosoftEdgeWebview2Setup.exe"
        Goto install_webview2
      !endif

      !if "${INSTALLWEBVIEW2MODE}" == "embedBootstrapper"
        Delete "$TEMP\MicrosoftEdgeWebview2Setup.exe"
        File "/oname=$TEMP\MicrosoftEdgeWebview2Setup.exe" "${WEBVIEW2BOOTSTRAPPERPATH}"
        DetailPrint "$(installingWebview2)"
        StrCpy $6 "$TEMP\MicrosoftEdgeWebview2Setup.exe"
        Goto install_webview2
      !endif

      !if "${INSTALLWEBVIEW2MODE}" == "offlineInstaller"
        Delete "$TEMP\MicrosoftEdgeWebView2RuntimeInstaller.exe"
        File "/oname=$TEMP\MicrosoftEdgeWebView2RuntimeInstaller.exe" "${WEBVIEW2INSTALLERPATH}"
        DetailPrint "$(installingWebview2)"
        StrCpy $6 "$TEMP\MicrosoftEdgeWebView2RuntimeInstaller.exe"
        Goto install_webview2
      !endif

      Goto webview2_done

      install_webview2:
        DetailPrint "$(installingWebview2)"
        ExecWait "$6 ${WEBVIEW2INSTALLERARGS} /install" $1
        ${If} $1 = 0
          DetailPrint "$(webview2InstallSuccess)"
        ${Else}
          DetailPrint "$(webview2InstallError)"
          Abort "$(webview2AbortError)"
        ${EndIf}
      webview2_done:
    ${EndIf}
  ${Else}
    !if "${MINIMUMWEBVIEW2VERSION}" != ""
      ${VersionCompare} "${MINIMUMWEBVIEW2VERSION}" "$4" $R0
      ${If} $R0 = 1
        update_webview:
          DetailPrint "$(installingWebview2)"
          ${If} ${RunningX64}
            ReadRegStr $R1 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate" "path"
          ${Else}
            ReadRegStr $R1 HKLM "SOFTWARE\Microsoft\EdgeUpdate" "path"
          ${EndIf}
          ${If} $R1 == ""
            ReadRegStr $R1 HKCU "SOFTWARE\Microsoft\EdgeUpdate" "path"
          ${EndIf}
          ${If} $R1 != ""
            ExecWait `"$R1" /install appguid=${WEBVIEW2APPGUID}&needsadmin=true` $1
            ${If} $1 = 0
              DetailPrint "$(webview2InstallSuccess)"
            ${Else}
              MessageBox MB_ICONEXCLAMATION|MB_ABORTRETRYIGNORE "$(webview2InstallError)" IDIGNORE ignore IDRETRY update_webview
              Quit
              ignore:
            ${EndIf}
          ${EndIf}
      ${EndIf}
    !endif
  ${EndIf}
SectionEnd

Section Install
  SetOutPath $INSTDIR

  !ifmacrodef NSIS_HOOK_PREINSTALL
    !insertmacro NSIS_HOOK_PREINSTALL
  !endif

  !insertmacro CheckIfAppIsRunning "$INSTDIR\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"
  ${If} $PerUserUninstaller != ""
    !insertmacro CheckIfAppIsRunning "$PerUserDir\$PerUserBinary" "${PRODUCTNAME}"
  ${EndIf}
  ${If} $LegacyUninstaller != ""
    !insertmacro CheckIfAppIsRunning "$LegacyDir\${LEGACYNAME}.exe" "${LEGACYNAME}"
  ${EndIf}

  File "${MAINBINARYSRCPATH}"

  {{#each resources_dirs}}
    CreateDirectory "$INSTDIR\\{{this}}"
  {{/each}}
  {{#each resources}}
    File /a "/oname={{this.[1]}}" "{{no-escape @key}}"
  {{/each}}

  {{#each binaries}}
    File /a "/oname={{this}}" "{{no-escape @key}}"
  {{/each}}

  {{#each file_associations as |association| ~}}
    {{#each association.ext as |ext| ~}}
       !insertmacro APP_ASSOCIATE "{{ext}}" "{{or association.name ext}}" "{{association-description association.description ext}}" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0" "Open with ${PRODUCTNAME}" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
    {{/each}}
  {{/each}}

  {{#each deep_link_protocols as |protocol| ~}}
    WriteRegStr SHCTX "Software\Classes\\{{protocol}}" "URL Protocol" ""
    WriteRegStr SHCTX "Software\Classes\\{{protocol}}" "" "URL:${BUNDLEID} protocol"
    WriteRegStr SHCTX "Software\Classes\\{{protocol}}\DefaultIcon" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"
    WriteRegStr SHCTX "Software\Classes\\{{protocol}}\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  {{/each}}

  WriteUninstaller "$INSTDIR\uninstall.exe"

  WriteRegStr SHCTX "${MANUPRODUCTKEY}" "" $INSTDIR
  ; O idioma escolhido: o OpenDoo abre nele (Language) e a próxima instalação e o desinstalador também (Installer
  ; Language, o LCID que o Modern UI lê).
  ${If} $LANGUAGE = 1046
    WriteRegStr SHCTX "${MANUPRODUCTKEY}" "Language" "pt-BR"
  ${ElseIf} $LANGUAGE = 1034
    WriteRegStr SHCTX "${MANUPRODUCTKEY}" "Language" "es"
  ${Else}
    WriteRegStr SHCTX "${MANUPRODUCTKEY}" "Language" "en"
  ${EndIf}
  WriteRegStr HKCU "${MANUPRODUCTKEY}" "Installer Language" $LANGUAGE

  ${If} $PerUserUninstaller != ""
    Call RemovePerUserInstall
  ${EndIf}
  ${If} $LegacyUninstaller != ""
    Call RemoveLegacyInstall
  ${EndIf}

  WriteRegStr SHCTX "${UNINSTKEY}" "MainBinaryName" "${MAINBINARYNAME}.exe"

  ; Aplicativos instalados do Windows
  WriteRegStr SHCTX "${UNINSTKEY}" "DisplayName" "${PRODUCTNAME}"
  WriteRegStr SHCTX "${UNINSTKEY}" "DisplayIcon" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\""
  WriteRegStr SHCTX "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr SHCTX "${UNINSTKEY}" "Publisher" "${MANUFACTURER}"
  WriteRegStr SHCTX "${UNINSTKEY}" "InstallLocation" "$\"$INSTDIR$\""
  WriteRegStr SHCTX "${UNINSTKEY}" "UninstallString" "$\"$INSTDIR\uninstall.exe$\""
  WriteRegStr SHCTX "${UNINSTKEY}" "QuietUninstallString" "$\"$INSTDIR\uninstall.exe$\" /S"
  WriteRegDWORD SHCTX "${UNINSTKEY}" "NoModify" "1"
  WriteRegDWORD SHCTX "${UNINSTKEY}" "NoRepair" "1"

  ${GetSize} "$INSTDIR" "/M=uninstall.exe /S=0K /G=0" $0 $1 $2
  IntOp $0 $0 + ${ESTIMATEDSIZE}
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD SHCTX "${UNINSTKEY}" "EstimatedSize" "$0"

  !if "${HOMEPAGE}" != ""
    WriteRegStr SHCTX "${UNINSTKEY}" "URLInfoAbout" "${HOMEPAGE}"
    WriteRegStr SHCTX "${UNINSTKEY}" "URLUpdateInfo" "${HOMEPAGE}"
    WriteRegStr SHCTX "${UNINSTKEY}" "HelpLink" "${HOMEPAGE}"
  !endif

  ; Sem telas, os atalhos que a última tela ofereceria: os que a instalação antiga por usuário tinha, ou ambos na
  ; primeira instalação; nunca numa atualização comum ou com /NS. Com telas, quem cria é FinishLeave.
  ${If} $PassiveMode = 1
  ${OrIf} ${Silent}
    ${If} $Migrated = 1
      ${IfThen} $HadStartMenu = 1 ${|} Call CreateStartMenuShortcut ${|}
      ${IfThen} $HadDesktop = 1 ${|} Call CreateDesktopShortcut ${|}
    ${ElseIf} $Installed = 0
    ${AndIf} $UpdateMode <> 1
    ${AndIf} $NoShortcutMode <> 1
      Call CreateStartMenuShortcut
      Call CreateDesktopShortcut
    ${EndIf}
  ${EndIf}

  !ifmacrodef NSIS_HOOK_POSTINSTALL
    !insertmacro NSIS_HOOK_POSTINSTALL
  !endif

  ${If} $PassiveMode = 1
    SetAutoClose true
  ${EndIf}
SectionEnd

Function .onInstSuccess
  ; /R abre o app de novo depois de uma instalação sem telas (é o que o updater pede).
  ${If} $PassiveMode = 1
  ${OrIf} ${Silent}
    ${GetOptions} $CMDLINE "/R" $R0
    ${IfNot} ${Errors}
      ${GetOptions} $CMDLINE "/ARGS" $R0
      nsis_tauri_utils::RunAsUser "$INSTDIR\${MAINBINARYNAME}.exe" "$R0"
    ${EndIf}
  ${EndIf}
FunctionEnd

Function un.onInit
  !insertmacro SetContext
  !insertmacro MUI_UNGETLANGUAGE

  ${GetOptions} $CMDLINE "/P" $PassiveMode
  ${IfNot} ${Errors}
    StrCpy $PassiveMode 1
  ${EndIf}

  ${GetOptions} $CMDLINE "/UPDATE" $UpdateMode
  ${IfNot} ${Errors}
    StrCpy $UpdateMode 1
  ${EndIf}
FunctionEnd

Section Uninstall
  !ifmacrodef NSIS_HOOK_PREUNINSTALL
    !insertmacro NSIS_HOOK_PREUNINSTALL
  !endif

  ; Fechar o OpenDoo também encerra os MCPs que ele abriu (mcp.rs põe todos num job do Windows).
  !insertmacro CheckIfAppIsRunning "$INSTDIR\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"

  Delete "$INSTDIR\${MAINBINARYNAME}.exe"

  {{#each resources}}
    Delete "$INSTDIR\\{{this.[1]}}"
  {{/each}}

  {{#each binaries}}
    Delete "$INSTDIR\\{{this}}"
  {{/each}}

  {{#each file_associations as |association| ~}}
    {{#each association.ext as |ext| ~}}
      !insertmacro APP_UNASSOCIATE "{{ext}}" "{{or association.name ext}}"
    {{/each}}
  {{/each}}

  {{#each deep_link_protocols as |protocol| ~}}
    ReadRegStr $R7 SHCTX "Software\Classes\\{{protocol}}\shell\open\command" ""
    ${If} $R7 == "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
      DeleteRegKey SHCTX "Software\Classes\\{{protocol}}"
    ${EndIf}
  {{/each}}

  Delete "$INSTDIR\uninstall.exe"

  {{#each resources_ancestors}}
  RMDir /REBOOTOK "$INSTDIR\\{{this}}"
  {{/each}}
  RMDir "$INSTDIR"

  ${If} $UpdateMode <> 1
    !insertmacro DeleteAppUserModelId
    Call un.RemoveStartMenuShortcut
    Call un.RemoveDesktopShortcut
    ; "Iniciar com o Windows", se um dia o app ligar
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}"
  ${EndIf}

  DeleteRegKey SHCTX "${UNINSTKEY}"

  ; Remover tudo: configurações, histórico das execuções (o armazenamento do WebView2) e os MCPs que o OpenDoo
  ; instalou, com o cache npm deles. Nunca numa atualização.
  ${If} $DeleteAppDataCheckboxState = ${BST_CHECKED}
  ${AndIf} $UpdateMode <> 1
    DeleteRegKey SHCTX "${MANUPRODUCTKEY}"
    DeleteRegKey /ifempty SHCTX "${MANUKEY}"
    DeleteRegValue HKCU "${MANUPRODUCTKEY}" "Installer Language"
    DeleteRegKey /ifempty HKCU "${MANUPRODUCTKEY}"
    DeleteRegKey /ifempty HKCU "${MANUKEY}"

    SetShellVarContext current
    RmDir /r "$APPDATA\${BUNDLEID}"
    RmDir /r "$LOCALAPPDATA\${BUNDLEID}"
  ${EndIf}

  !ifmacrodef NSIS_HOOK_POSTUNINSTALL
    !insertmacro NSIS_HOOK_POSTUNINSTALL
  !endif

  ${If} $PassiveMode = 1
  ${OrIf} $UpdateMode = 1
    SetAutoClose true
  ${EndIf}
SectionEnd

; A v0.1.0 instalava só para o usuário, em %LOCALAPPDATA%. Ela sai pelo próprio desinstalador, em silêncio, que
; mantém os dados (ficam no mesmo lugar e a instalação nova os usa). Antes, anota quais atalhos do usuário existiam,
; para a instalação nova criar os mesmos.
Function RemovePerUserInstall
  SetShellVarContext current
  StrCpy $HadStartMenu 0
  StrCpy $HadDesktop 0
  ${IfThen} ${FileExists} "${STARTMENULINK}" ${|} StrCpy $HadStartMenu 1 ${|}
  ${IfThen} ${FileExists} "${DESKTOPLINK}" ${|} StrCpy $HadDesktop 1 ${|}
  SetShellVarContext all

  ${If} ${FileExists} "$PerUserUninstaller"
    ExecWait '"$PerUserUninstaller" /S _?=$PerUserDir'
    Delete "$PerUserUninstaller"
    RMDir "$PerUserDir"
  ${EndIf}
  DeleteRegKey HKCU "${UNINSTKEY}"
  DeleteRegKey HKCU "${LEGACYUNINSTKEY}"
  StrCpy $Migrated 1
FunctionEnd

!macro LegacyShortcutsExist
  ${IfThen} ${FileExists} "$SMPROGRAMS\${LEGACYNAME}.lnk" ${|} StrCpy $HadStartMenu 1 ${|}
  ${IfThen} ${FileExists} "$DESKTOP\${LEGACYNAME}.lnk" ${|} StrCpy $HadDesktop 1 ${|}
!macroend

!macro RemoveLegacyShortcut LINK
  !insertmacro IsShortcutTarget "${LINK}" "$LegacyDir\${LEGACYNAME}.exe"
  Pop $0
  ${If} $0 = 1
    !insertmacro UnpinShortcut "${LINK}"
    Delete "${LINK}"
  ${EndIf}
!macroend

; O Doable sai pelo próprio desinstalador, em silêncio e sem /UPDATE: os atalhos dele vão embora e os dados ficam
; (só saem com "Remover tudo", que em silêncio não é marcado). Antes, anota os atalhos que existiam, para os do
; OpenDoo serem os mesmos. O registro dele (pasta e idioma) sai junto: o OpenDoo grava o seu.
Function RemoveLegacyInstall
  !insertmacro LegacyShortcutsExist
  SetShellVarContext current
  !insertmacro LegacyShortcutsExist
  SetShellVarContext all

  ${If} ${FileExists} "$LegacyUninstaller"
    ExecWait '"$LegacyUninstaller" /S _?=$LegacyDir'
    Delete "$LegacyUninstaller"
    RMDir "$LegacyDir"
  ${EndIf}
  ; Um atalho que o desinstalador não apagou e que abriria o executável que não existe mais.
  SetShellVarContext current
  !insertmacro RemoveLegacyShortcut "$SMPROGRAMS\${LEGACYNAME}.lnk"
  !insertmacro RemoveLegacyShortcut "$DESKTOP\${LEGACYNAME}.lnk"
  SetShellVarContext all
  !insertmacro RemoveLegacyShortcut "$SMPROGRAMS\${LEGACYNAME}.lnk"
  !insertmacro RemoveLegacyShortcut "$DESKTOP\${LEGACYNAME}.lnk"

  DeleteRegKey SHCTX "${LEGACYUNINSTKEY}"
  DeleteRegKey SHCTX "${LEGACYPRODUCTKEY}"
  DeleteRegKey /ifempty SHCTX "${LEGACYMANUKEY}"
  DeleteRegKey HKCU "${LEGACYPRODUCTKEY}"
  DeleteRegKey /ifempty HKCU "${LEGACYMANUKEY}"
  StrCpy $Migrated 1
FunctionEnd

Function RestorePreviousInstallLocation
  ReadRegStr $4 SHCTX "${MANUPRODUCTKEY}" ""
  StrCmp $4 "" +2 0
    StrCpy $INSTDIR $4
FunctionEnd

Function CreateStartMenuShortcut
  CreateShortcut "${STARTMENULINK}" "$INSTDIR\${MAINBINARYNAME}.exe"
  !insertmacro SetLnkAppUserModelId "${STARTMENULINK}"
FunctionEnd

Function CreateDesktopShortcut
  CreateShortcut "${DESKTOPLINK}" "$INSTDIR\${MAINBINARYNAME}.exe"
  !insertmacro SetLnkAppUserModelId "${DESKTOPLINK}"
FunctionEnd

; Só apaga atalhos que abrem este OpenDoo; um atalho com o mesmo nome apontando para outro lugar fica.
!macro REMOVE_SHORTCUT_FUNCTION NAME LINK
  Function ${NAME}
    !insertmacro IsShortcutTarget "${LINK}" "$INSTDIR\${MAINBINARYNAME}.exe"
    Pop $0
    ${If} $0 = 1
      !insertmacro UnpinShortcut "${LINK}"
      Delete "${LINK}"
    ${EndIf}
  FunctionEnd
!macroend
!insertmacro REMOVE_SHORTCUT_FUNCTION RemoveStartMenuShortcut "${STARTMENULINK}"
!insertmacro REMOVE_SHORTCUT_FUNCTION RemoveDesktopShortcut "${DESKTOPLINK}"
!insertmacro REMOVE_SHORTCUT_FUNCTION un.RemoveStartMenuShortcut "${STARTMENULINK}"
!insertmacro REMOVE_SHORTCUT_FUNCTION un.RemoveDesktopShortcut "${DESKTOPLINK}"
