; Visual do instalador do OpenDoo: uma janela pequena, escura e sem moldura, com cantos arredondados e a tecla do
; OpenDoo no meio, no lugar do assistente do NSIS. Quatro telas, com a tecla sempre no mesmo lugar:
;
;   0. Idioma: inglês, português ou espanhol. O NSIS só troca o idioma dos textos antes de abrir a janela, então
;      escolher outro abre o instalador de novo, já nele, no mesmo lugar (UiLanguageLeave);
;   1. Instalar: a tecla parada, o nome, a versão e o botão. Na primeira instalação, a pasta, com um link para trocar;
;   2. Instalando: a tecla apertando sem parar e uma barra fina embaixo (é a página de instalação do NSIS, rearrumada);
;   3. Pronto: a tecla aperta uma vez e o visto se desenha; os atalhos, abrir o app e o botão Concluir.
;
; A tecla, os botões, as caixas de marcar e o X são imagens geradas por scripts/installer-art.ps1 em windows/art, uma
; por escala de tela, fora do git: o Tauri roda o script antes de empacotar (build > beforeBundleCommand). A tecla é um
; AVI tocado pelo controle de animação do Windows, que roda numa linha de execução própria: ela se mexe enquanto o
; NSIS copia os arquivos. Botões e caixas são imagens clicáveis (STATIC com SS_NOTIFY); Enter e Esc continuam
; passando pelos botões do NSIS, que ficam fora da área visível.
;
; Sem barra de título, o arraste vem de um timer: quando o botão do mouse desce sobre o fundo, um texto ou a tecla
; (não sobre um botão, uma caixa ou o link), a janela pede ao Windows para segui-lo como se fosse a barra de título.
; O clique num STATIC só chega quando o botão sobe, tarde demais para isso. O timer é do nsDialogs, então durante a
; instalação, que é a página do NSIS, a janela fica parada.
;
; Quem inclui tem PRODUCTNAME, VERSION e as variáveis Installed e LegacyUninstaller (o Doable, nome antigo do app),
; as funções UiSkipPage (Abort quando a tela não deve aparecer), UiFinishDefaults e UiFinishLeave, e os textos ui* de
; cada idioma. O desinstalador continua com as telas do Modern UI. Só ASCII nos textos daqui: o arquivo entra no NSIS
; sem conversão de codificação; o que tem acento fica nos .nsh de idioma.

!define /ifndef UI_ART "${__FILEDIR__}\art"

; Medidas em pixels a 100%; UiPx converte para a escala da janela.
!define UI_W 440
!define UI_H 350
!define UI_RADIUS 16
!define UI_KEY 96
!define UI_KEY_Y 46
; Cores (as mesmas de installer-art.ps1). As do SetCtlColors são RRGGBB; as das mensagens da barra, 0x00BBGGRR.
!define UI_BG 19191C
!define UI_INK F2F2F4
!define UI_MUTED A0A0A8
!define UI_BAR 0x00F4F2F2
!define UI_TRACK 0x00312C2C

!define UI_SWP_NOSIZE 0x0001
!define UI_SWP_NOZORDER 0x0004
!define UI_SWP_NOACTIVATE 0x0010
!define UI_SWP_FRAMECHANGED 0x0020
!define UI_ACS_CENTER 0x1
!define UI_ACM_OPENW 0x467
!define UI_ACM_PLAY 0x465
!define UI_PBM_SETBARCOLOR 0x409
!define UI_PBM_SETBKCOLOR 0x2001
!define UI_PBS_SMOOTH 0x1
!define UI_STM_SETIMAGE 0x172
!define UI_SS_BITMAP 0xE
!define UI_WS_CAPTION 0x00C00000
!define UI_WS_THICKFRAME 0x00040000
!define UI_WS_SYSMENU 0x00080000

; A barra de tarefas mostra só o nome, sem ": Instalando" e ": Concluído".
SubCaption 3 " "
SubCaption 4 " "

Var UiDpi
Var UiW
Var UiH
Var UiLang
Var UiFontTitle
Var UiFontText
Var UiFontSmall
Var UiPage
Var UiKey
Var UiFolder
Var UiStatus
Var UiLabel
Var UiImage
; As três caixas da última tela: a imagem, o texto ao lado (também clicável) e se está marcada (1) ou não (0).
Var UiStartMenu
Var UiStartMenuText
Var UiStartMenuOn
Var UiDesktop
Var UiDesktopText
Var UiDesktopOn
Var UiLaunch
Var UiLaunchText
Var UiLaunchOn
; Tela de idioma: as três opções (imagem e texto) e o idioma marcado (o LCID: 1033, 1046 ou 1034).
Var UiLangEn
Var UiLangEnText
Var UiLangPt
Var UiLangPtText
Var UiLangEs
Var UiLangEsText
Var UiLangChoice
; 1 quando este instalador foi aberto de novo pela tela de idioma (/LANGID=): ela não aparece outra vez.
Var UiRelaunched
Var UiFontTiny
; Se o botão do mouse estava apertado na última passada do timer de arraste.
Var UiMouseDown

!macro UiPx OUT VALUE
  IntOp ${OUT} ${VALUE} * $UiDpi
  IntOp ${OUT} ${OUT} / 96
!macroend

; Rótulo centralizado na largura toda da janela.
!macro UiCenteredLabel PARENT Y H TEXT FONT COLOR OUT
  !insertmacro UiPx $R1 ${Y}
  !insertmacro UiPx $R2 ${H}
  System::Call 'user32::CreateWindowExW(i 0, w "STATIC", w "${TEXT}", i ${WS_CHILD}|${WS_VISIBLE}|${SS_CENTER}|${SS_NOPREFIX}, i 0, i R1, i $UiW, i R2, p ${PARENT}, p 0, p 0, p 0) p .s'
  Pop ${OUT}
  SendMessage ${OUT} ${WM_SETFONT} ${FONT} 1
  SetCtlColors ${OUT} "${COLOR}" "${UI_BG}"
!macroend

; A tecla, centralizada. REPEAT e RANGE vão para ACM_PLAY: "1 0" parada no primeiro quadro, "-1 0xFFFF0000" sem
; parar, "1 0xFFFF0000" uma vez até o fim (o último quadro é a tecla em repouso com o visto).
!macro UiKey PARENT REPEAT RANGE
  !insertmacro UiPx $R1 ${UI_KEY}
  !insertmacro UiPx $R2 ${UI_KEY_Y}
  IntOp $R3 $UiW - $R1
  IntOp $R3 $R3 / 2
  System::Call 'user32::CreateWindowExW(i 0, w "SysAnimate32", w "", i ${WS_CHILD}|${WS_VISIBLE}|${UI_ACS_CENTER}, i R3, i R2, i R1, i R1, p ${PARENT}, p 0, p 0, p 0) p .s'
  Pop $UiKey
  SendMessage $UiKey ${UI_ACM_OPENW} 0 "STR:$PLUGINSDIR\key.avi"
  SendMessage $UiKey ${UI_ACM_PLAY} ${REPEAT} ${RANGE}
!macroend

; Imagem clicável numa página do nsDialogs. O STATIC com SS_BITMAP fica do tamanho da imagem.
!macro UiPicture X Y FILE OUT
  nsDialogs::CreateControl STATIC ${WS_CHILD}|${WS_VISIBLE}|${UI_SS_BITMAP}|${SS_NOTIFY} 0 ${X} ${Y} 1 1 ""
  Pop ${OUT}
  ${NSD_SetImage} ${OUT} "${FILE}" $UiImage
!macroend

; Botão (imagem com o texto do idioma), centralizado, 140 x 36 a 100%.
!macro UiButton KEY Y FUNC
  !insertmacro UiPx $R1 140
  !insertmacro UiPx $R4 ${Y}
  IntOp $R3 $UiW - $R1
  IntOp $R3 $R3 / 2
  !insertmacro UiPicture $R3 $R4 "$PLUGINSDIR\${KEY}-$UiLang.bmp" $0
  ${NSD_OnClick} $0 ${FUNC}
!macroend

; O X no canto de cima, em vez da barra de título.
!macro UiCloseX FUNC
  !insertmacro UiPx $R1 40
  IntOp $R3 $UiW - $R1
  !insertmacro UiPx $R4 8
  !insertmacro UiPicture $R3 $R4 "$PLUGINSDIR\close.bmp" $0
  ${NSD_OnClick} $0 ${FUNC}
!macroend

; Cria a página do nsDialogs cobrindo a janela inteira.
!macro UiNewPage
  nsDialogs::Create 1044
  Pop $UiPage
  SetCtlColors $UiPage "" "${UI_BG}"
  System::Call 'user32::SetWindowPos(p $UiPage, p 0, i 0, i 0, i $UiW, i $UiH, i ${UI_SWP_NOZORDER}|${UI_SWP_NOACTIVATE})'
!macroend

; Liga o arraste da página. Começa como se o botão já estivesse apertado: o clique que trouxe a página não conta.
!macro UiDragArea
  StrCpy $UiMouseDown 1
  ${NSD_CreateTimer} UiDragPoll 20
!macroend

!macro UiHide ID
  GetDlgItem $0 $HWNDPARENT ${ID}
  ShowWindow $0 ${SW_HIDE}
!macroend

!macro UiOffscreen ID
  GetDlgItem $0 $HWNDPARENT ${ID}
  ShowWindow $0 ${SW_HIDE}
  System::Call 'user32::SetWindowPos(p r0, p 0, i -4000, i -4000, i 0, i 0, i ${UI_SWP_NOZORDER}|${UI_SWP_NOACTIVATE}|${UI_SWP_NOSIZE})'
!macroend

; As imagens da escala da tela vão para $PLUGINSDIR com nomes fixos; os botões, nos dois idiomas.
!macro UiExtract DPI
  File "/oname=$PLUGINSDIR\key.avi" "${UI_ART}\key-${DPI}.avi"
  File "/oname=$PLUGINSDIR\close.bmp" "${UI_ART}\close-${DPI}.bmp"
  File "/oname=$PLUGINSDIR\check-on.bmp" "${UI_ART}\check-on-${DPI}.bmp"
  File "/oname=$PLUGINSDIR\check-off.bmp" "${UI_ART}\check-off-${DPI}.bmp"
  File "/oname=$PLUGINSDIR\radio-on.bmp" "${UI_ART}\radio-on-${DPI}.bmp"
  File "/oname=$PLUGINSDIR\radio-off.bmp" "${UI_ART}\radio-off-${DPI}.bmp"
  !insertmacro UiExtractButton uiContinueButton ${DPI}
  !insertmacro UiExtractButton uiInstallButton ${DPI}
  !insertmacro UiExtractButton uiUpdateButton ${DPI}
  !insertmacro UiExtractButton uiFinishButton ${DPI}
  !insertmacro UiExtractButton uiCloseButton ${DPI}
!macroend

!macro UiExtractButton KEY DPI
  File "/oname=$PLUGINSDIR\${KEY}-pt.bmp" "${UI_ART}\${KEY}-pt-${DPI}.bmp"
  File "/oname=$PLUGINSDIR\${KEY}-en.bmp" "${UI_ART}\${KEY}-en-${DPI}.bmp"
  File "/oname=$PLUGINSDIR\${KEY}-es.bmp" "${UI_ART}\${KEY}-es-${DPI}.bmp"
!macroend

; Avança como o botão Próximo do NSIS, que fica fora da janela.
Function UiNext
  Pop $0
  SendMessage $HWNDPARENT ${WM_COMMAND} 1 0
FunctionEnd

; Timer do arraste. Só o instante em que o botão desce conta, e só se o que está embaixo do mouse for desta página e
; não for clicável: a própria página, a tecla ou um texto sem SS_NOTIFY.
Function UiDragPoll
  System::Call 'user32::GetSystemMetrics(i 23) i .r0'
  ${If} $0 <> 0
    StrCpy $0 2
  ${Else}
    StrCpy $0 1
  ${EndIf}
  System::Call 'user32::GetAsyncKeyState(i r0) i .r1'
  IntOp $1 $1 & 0x8000
  ${If} $1 = 0
    StrCpy $UiMouseDown 0
    Return
  ${EndIf}
  ${IfThen} $UiMouseDown = 1 ${|} Return ${|}
  StrCpy $UiMouseDown 1

  System::Call '*(i,i) p .r9'
  System::Call 'user32::GetCursorPos(p r9)'
  System::Call '*$9(i .r2, i .r3)'
  System::Free $9
  System::Call 'user32::WindowFromPoint(i r2, i r3) p .r4'
  ${If} $4 <> $UiPage
    System::Call 'user32::GetParent(p r4) p .r5'
    ${IfThen} $5 <> $UiPage ${|} Return ${|}
    System::Call 'user32::GetClassNameW(p r4, w .r6, i 64)'
    ${If} $6 == "Static"
      System::Call 'user32::GetWindowLongW(p r4, i ${GWL_STYLE}) i .r7'
      IntOp $7 $7 & ${SS_NOTIFY}
      ${IfThen} $7 <> 0 ${|} Return ${|}
    ${ElseIf} $6 != "SysAnimate32"
      Return
    ${EndIf}
  ${EndIf}

  ; O Windows move a janela até o botão subir. Sem o timer enquanto isso: ele dispararia de novo dentro do arraste.
  ${NSD_KillTimer} UiDragPoll
  IntOp $3 $3 << 16
  IntOp $2 $2 & 0xFFFF
  IntOp $3 $3 | $2
  System::Call 'user32::ReleaseCapture()'
  SendMessage $HWNDPARENT ${WM_NCLBUTTONDOWN} 2 $3
  StrCpy $UiMouseDown 0
  ${NSD_CreateTimer} UiDragPoll 20
FunctionEnd

; Fecha como o Cancelar do NSIS.
Function UiCancel
  Pop $0
  SendMessage $HWNDPARENT ${WM_COMMAND} 2 0
FunctionEnd

Function UiGuiInit
  System::Call 'user32::GetDpiForWindow(p $HWNDPARENT) i .s'
  Pop $UiDpi
  ${If} $UiDpi < 96
    StrCpy $UiDpi 96
  ${EndIf}

  ${If} $LANGUAGE = 1046
    StrCpy $UiLang pt
  ${ElseIf} $LANGUAGE = 1034
    StrCpy $UiLang es
  ${Else}
    StrCpy $UiLang en
  ${EndIf}

  InitPluginsDir
  ${If} $UiDpi >= 288
    !insertmacro UiExtract 288
  ${ElseIf} $UiDpi >= 192
    !insertmacro UiExtract 192
  ${ElseIf} $UiDpi >= 144
    !insertmacro UiExtract 144
  ${ElseIf} $UiDpi >= 120
    !insertmacro UiExtract 120
  ${Else}
    !insertmacro UiExtract 96
  ${EndIf}

  ; Sem moldura nem barra de título: a janela é só o conteúdo, no mesmo centro de antes.
  !insertmacro UiPx $UiW ${UI_W}
  !insertmacro UiPx $UiH ${UI_H}
  System::Call 'user32::GetWindowLongW(p $HWNDPARENT, i ${GWL_STYLE}) i .r7'
  IntOp $8 ${UI_WS_CAPTION} | ${UI_WS_THICKFRAME}
  IntOp $8 $8 | ${UI_WS_SYSMENU}
  IntOp $8 $8 | ${WS_BORDER}
  IntOp $8 $8 | ${WS_MAXIMIZEBOX}
  IntOp $8 $8 | ${WS_MINIMIZEBOX}
  IntOp $8 $8 ~
  IntOp $7 $7 & $8
  System::Call 'user32::SetWindowLongW(p $HWNDPARENT, i ${GWL_STYLE}, i r7)'
  ; Sem as bordas estendidas do diálogo (WS_EX_DLGMODALFRAME, WINDOWEDGE, CLIENTEDGE e STATICEDGE).
  System::Call 'user32::GetWindowLongW(p $HWNDPARENT, i ${GWL_EXSTYLE}) i .r7'
  IntOp $7 $7 & 0xFFFDFCFE
  System::Call 'user32::SetWindowLongW(p $HWNDPARENT, i ${GWL_EXSTYLE}, i r7)'

  System::Call '*(i,i,i,i) p .r9'
  System::Call 'user32::GetWindowRect(p $HWNDPARENT, p r9)'
  System::Call '*$9(i .r1, i .r2, i .r3, i .r4)'
  System::Free $9
  IntOp $3 $3 - $1
  IntOp $3 $3 - $UiW
  IntOp $3 $3 / 2
  IntOp $1 $1 + $3
  IntOp $4 $4 - $2
  IntOp $4 $4 - $UiH
  IntOp $4 $4 / 2
  IntOp $2 $2 + $4
  ; Aberto de novo pela tela de idioma: no lugar onde a janela anterior estava (/XY=x:y).
  ${GetOptions} $CMDLINE "/XY=" $0
  ${IfNot} ${Errors}
    ${WordFind} $0 ":" "+1" $1
    ${WordFind} $0 ":" "+2" $2
  ${EndIf}
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i r1, i r2, i $UiW, i $UiH, i ${UI_SWP_NOZORDER}|${UI_SWP_NOACTIVATE}|${UI_SWP_FRAMECHANGED})'

  ; Cantos arredondados: a janela vira um retângulo de cantos redondos (a região é dela daqui em diante).
  !insertmacro UiPx $5 ${UI_RADIUS}
  IntOp $5 $5 * 2
  IntOp $6 $UiW + 1
  IntOp $7 $UiH + 1
  System::Call 'gdi32::CreateRoundRectRgn(i 0, i 0, i r6, i r7, i r5, i r5) p .r8'
  System::Call 'user32::SetWindowRgn(p $HWNDPARENT, p r8, i 1)'

  ; O que é do assistente some: cabeçalho, linhas e marca. Os botões continuam existindo (Enter, Esc e Alt+F4 passam
  ; por eles), mas fora da área visível: o NSIS volta a mostrá-los em alguns momentos, e esconder não basta.
  !insertmacro UiHide 1028
  !insertmacro UiHide 1256
  !insertmacro UiHide 1034
  !insertmacro UiHide 1035
  !insertmacro UiHide 1036
  !insertmacro UiHide 1037
  !insertmacro UiHide 1038
  !insertmacro UiHide 1039
  !insertmacro UiHide 1045
  !insertmacro UiOffscreen 1
  !insertmacro UiOffscreen 2
  !insertmacro UiOffscreen 3
  SetCtlColors $HWNDPARENT "" "${UI_BG}"

  ; Segoe UI, a fonte do Windows; o tamanho do CreateFont é em pontos e já acompanha a escala.
  CreateFont $UiFontTitle "Segoe UI Semibold" 15 600
  CreateFont $UiFontText "Segoe UI" 10 400
  CreateFont $UiFontSmall "Segoe UI" 9 400
  CreateFont $UiFontTiny "Segoe UI" 8 400

  ; Avisa a janela anterior (a da tela de idioma) que esta já está pronta, para ela sair sem deixar a tela vazia.
  ${GetOptions} $CMDLINE "/READY=" $0
  ${IfNot} ${Errors}
    System::Call 'kernel32::CreateMutexW(p 0, i 0, w "OpenDooSetupReady-$0") p .r0'
  ${EndIf}
FunctionEnd

; Opção da tela de idioma: o círculo e o nome do idioma, os dois clicáveis. Coluna estreita, centralizada.
!macro UiOption Y TEXT BOX LABEL
  !insertmacro UiPx $R1 170
  IntOp $R3 $UiW - $R1
  IntOp $R3 $R3 / 2
  !insertmacro UiPx $R4 ${Y}
  !insertmacro UiPicture $R3 $R4 "$PLUGINSDIR\radio-off.bmp" ${BOX}
  ${NSD_OnClick} ${BOX} UiPickLanguage
  !insertmacro UiPx $R5 28
  IntOp $R3 $R3 + $R5
  !insertmacro UiPx $R5 3
  IntOp $R4 $R4 - $R5
  !insertmacro UiPx $R1 160
  !insertmacro UiPx $R2 24
  nsDialogs::CreateControl STATIC ${WS_CHILD}|${WS_VISIBLE}|${SS_NOTIFY}|${SS_NOPREFIX} 0 $R3 $R4 $R1 $R2 "${TEXT}"
  Pop ${LABEL}
  SendMessage ${LABEL} ${WM_SETFONT} $UiFontText 1
  SetCtlColors ${LABEL} "${UI_INK}" "${UI_BG}"
  ${NSD_OnClick} ${LABEL} UiPickLanguage
!macroend

!macro UiRadio BOX LCID
  ${If} $UiLangChoice = ${LCID}
    ${NSD_SetImage} ${BOX} "$PLUGINSDIR\radio-on.bmp" $UiImage
  ${Else}
    ${NSD_SetImage} ${BOX} "$PLUGINSDIR\radio-off.bmp" $UiImage
  ${EndIf}
!macroend

; 0. Idioma
Function UiLanguage
  Call UiSkipPage
  ${IfThen} $UiRelaunched = 1 ${|} Abort ${|}
  StrCpy $UiLangChoice $LANGUAGE
  !insertmacro UiNewPage
  !insertmacro UiCloseX UiCancel
  !insertmacro UiKey $UiPage 1 0
  !insertmacro UiCenteredLabel $UiPage 158 30 "$(uiLanguageTitle)" $UiFontTitle ${UI_INK} $0
  !insertmacro UiOption 200 "$(uiLangEnglish)" $UiLangEn $UiLangEnText
  !insertmacro UiOption 226 "$(uiLangPortuguese)" $UiLangPt $UiLangPtText
  !insertmacro UiOption 252 "$(uiLangSpanish)" $UiLangEs $UiLangEsText
  Call UiLanguageMarks
  !insertmacro UiButton uiContinueButton 292 UiNext
  !insertmacro UiDragArea
  nsDialogs::Show
FunctionEnd

Function UiPickLanguage
  Pop $0
  ${If} $0 == $UiLangPt
  ${OrIf} $0 == $UiLangPtText
    StrCpy $UiLangChoice 1046
  ${ElseIf} $0 == $UiLangEs
  ${OrIf} $0 == $UiLangEsText
    StrCpy $UiLangChoice 1034
  ${Else}
    StrCpy $UiLangChoice 1033
  ${EndIf}
  Call UiLanguageMarks
FunctionEnd

Function UiLanguageMarks
  !insertmacro UiRadio $UiLangEn 1033
  !insertmacro UiRadio $UiLangPt 1046
  !insertmacro UiRadio $UiLangEs 1034
FunctionEnd

; O mesmo idioma segue em frente. Outro abre este instalador de novo com /LANGID=, já de administrador (sem outro
; aviso do Windows), no lugar desta janela; esta espera a nova ficar pronta e sai.
Function UiLanguageLeave
  ${IfThen} $UiLangChoice = $LANGUAGE ${|} Return ${|}
  System::Call '*(i,i,i,i) p .r9'
  System::Call 'user32::GetWindowRect(p $HWNDPARENT, p r9)'
  System::Call '*$9(i .r1, i .r2, i, i)'
  System::Free $9
  System::Call 'kernel32::GetCurrentProcessId() i .r5'
  ${GetParameters} $6
  Exec '"$EXEPATH" /LANGID=$UiLangChoice /XY=$1:$2 /READY=$5 $6'
  ${ForEach} $7 1 50 + 1
    Sleep 100
    System::Call 'kernel32::OpenMutexW(i 0x00100000, i 0, w "OpenDooSetupReady-$5") p .r8'
    ${If} $8 P<> 0
      System::Call 'kernel32::CloseHandle(p r8)'
      ${Break}
    ${EndIf}
  ${Next}
  Quit
FunctionEnd

; 1. Instalar
Function UiWelcome
  Call UiSkipPage
  !insertmacro UiNewPage
  !insertmacro UiCloseX UiCancel
  !insertmacro UiKey $UiPage 1 0

  !insertmacro UiCenteredLabel $UiPage 158 30 "${PRODUCTNAME}" $UiFontTitle ${UI_INK} $0
  ${If} $LegacyUninstaller != ""
  ${AndIf} $Installed = 0
    !insertmacro UiCenteredLabel $UiPage 192 22 "$(uiLegacyText)" $UiFontText ${UI_MUTED} $0
    !insertmacro UiButton uiUpdateButton 236 UiNext
  ${ElseIf} $Installed = 1
    !insertmacro UiCenteredLabel $UiPage 192 22 "$(uiUpdateText)" $UiFontText ${UI_MUTED} $0
    !insertmacro UiButton uiUpdateButton 236 UiNext
  ${Else}
    !insertmacro UiButton uiInstallButton 214 UiNext

    ; Pasta, como link: abre a escolha de pasta do Windows.
    nsDialogs::CreateControl LINK ${__NSD_Link_STYLE} 0 0 0 1 1 ""
    Pop $UiFolder
    SendMessage $UiFolder ${WM_SETFONT} $UiFontSmall 1
    SetCtlColors $UiFolder "${UI_MUTED}" "${UI_BG}"
    Call UiFolderText
    ${NSD_OnClick} $UiFolder UiChooseFolder
  ${EndIf}

  ; A versão, pequena, no canto de baixo à direita.
  !insertmacro UiPx $R1 220
  !insertmacro UiPx $R2 18
  !insertmacro UiPx $R5 16
  IntOp $R3 $UiW - $R1
  IntOp $R3 $R3 - $R5
  IntOp $R4 $UiH - $R2
  IntOp $R4 $R4 - $R5
  nsDialogs::CreateControl STATIC ${WS_CHILD}|${WS_VISIBLE}|${SS_RIGHT}|${SS_NOPREFIX} 0 $R3 $R4 $R1 $R2 "$(uiVersion)"
  Pop $0
  SendMessage $0 ${WM_SETFONT} $UiFontTiny 1
  SetCtlColors $0 "${UI_MUTED}" "${UI_BG}"

  !insertmacro UiDragArea
  nsDialogs::Show
FunctionEnd

; O link do nsDialogs desenha o texto à esquerda; para ficar centralizado, ele ganha a largura exata do texto.
Function UiFolderText
  StrCpy $0 "$(uiFolderLink)"
  SendMessage $UiFolder ${WM_SETTEXT} 0 "STR:$0"
  StrLen $4 $0
  System::Call 'user32::GetDC(p $UiFolder) p .r1'
  System::Call 'gdi32::SelectObject(p r1, p $UiFontSmall) p .r2'
  System::Call '*(i,i) p .r3'
  System::Call 'gdi32::GetTextExtentPoint32W(p r1, w r0, i r4, p r3)'
  System::Call '*$3(i .r5, i)'
  System::Free $3
  System::Call 'gdi32::SelectObject(p r1, p r2)'
  System::Call 'user32::ReleaseDC(p $UiFolder, p r1)'
  !insertmacro UiPx $6 8
  IntOp $5 $5 + $6
  ${If} $5 > $UiW
    StrCpy $5 $UiW
  ${EndIf}
  IntOp $6 $UiW - $5
  IntOp $6 $6 / 2
  !insertmacro UiPx $R1 266
  !insertmacro UiPx $R2 20
  System::Call 'user32::SetWindowPos(p $UiFolder, p 0, i r6, i R1, i r5, i R2, i ${UI_SWP_NOZORDER}|${UI_SWP_NOACTIVATE})'
  System::Call 'user32::InvalidateRect(p $UiPage, p 0, i 1)'
FunctionEnd

Function UiChooseFolder
  Pop $0
  ${GetParent} "$INSTDIR" $1
  nsDialogs::SelectFolderDialog "$(uiChooseFolder)" "$1"
  Pop $0
  ${If} $0 != error
  ${AndIf} $0 != ""
    ; Como a tela de pasta do NSIS: a escolhida ganha uma pasta OpenDoo dentro, a não ser que já seja ela.
    ${GetFileName} "$0" $1
    ${If} $1 == "${PRODUCTNAME}"
      StrCpy $INSTDIR "$0"
    ${Else}
      ; Raiz de um disco (D:\) já termina com a barra.
      StrCpy $2 $0 1 -1
      ${If} $2 == "\"
        StrCpy $INSTDIR "$0${PRODUCTNAME}"
      ${Else}
        StrCpy $INSTDIR "$0\${PRODUCTNAME}"
      ${EndIf}
    ${EndIf}
    Call UiFolderText
  ${EndIf}
FunctionEnd

; 2. Instalando: a página de instalação do NSIS, com a lista de arquivos e o texto de detalhe escondidos.
Function UiInstShow
  FindWindow $1 "#32770" "" $HWNDPARENT
  SetCtlColors $1 "" "${UI_BG}"
  System::Call 'user32::GetWindowLongW(p r1, i ${GWL_STYLE}) i .r2'
  IntOp $2 $2 | ${WS_CLIPSIBLINGS}
  System::Call 'user32::SetWindowLongW(p r1, i ${GWL_STYLE}, i r2)'
  System::Call 'user32::SetWindowPos(p r1, p 0, i 0, i 0, i $UiW, i $UiH, i ${UI_SWP_NOZORDER}|${UI_SWP_NOACTIVATE})'

  GetDlgItem $0 $1 1016
  ShowWindow $0 ${SW_HIDE}
  GetDlgItem $0 $1 1027
  ShowWindow $0 ${SW_HIDE}
  GetDlgItem $UiStatus $1 1006
  ShowWindow $UiStatus ${SW_HIDE}

  !insertmacro UiKey $1 -1 0xFFFF0000
  ${If} $Installed = 1
  ${OrIf} $LegacyUninstaller != ""
    !insertmacro UiCenteredLabel $1 162 24 "$(uiUpdating)" $UiFontText ${UI_INK} $UiLabel
  ${Else}
    !insertmacro UiCenteredLabel $1 162 24 "$(uiInstalling)" $UiFontText ${UI_INK} $UiLabel
  ${EndIf}

  ; Barra fina e lisa: sem o tema do Windows ela aceita as cores e perde o verde e a borda.
  GetDlgItem $0 $1 1004
  System::Call 'uxtheme::SetWindowTheme(p r0, w " ", w " ")'
  System::Call 'user32::GetWindowLongW(p r0, i ${GWL_STYLE}) i .r2'
  IntOp $3 ${WS_BORDER} ~
  IntOp $2 $2 & $3
  IntOp $2 $2 | ${UI_PBS_SMOOTH}
  System::Call 'user32::SetWindowLongW(p r0, i ${GWL_STYLE}, i r2)'
  System::Call 'user32::SetWindowLongW(p r0, i ${GWL_EXSTYLE}, i 0)'
  SendMessage $0 ${UI_PBM_SETBARCOLOR} 0 ${UI_BAR}
  SendMessage $0 ${UI_PBM_SETBKCOLOR} 0 ${UI_TRACK}
  !insertmacro UiPx $R1 240
  !insertmacro UiPx $R2 200
  !insertmacro UiPx $R4 4
  IntOp $R3 $UiW - $R1
  IntOp $R3 $R3 / 2
  System::Call 'user32::SetWindowPos(p r0, p 0, i R3, i R2, i R1, i R4, i ${UI_SWP_NOZORDER}|${UI_SWP_NOACTIVATE}|${UI_SWP_FRAMECHANGED})'
FunctionEnd

; O NSIS chama a saída da página de instalação quando ela termina, com sucesso ou não. Se parou no meio, a tecla
; para, o título diz que não deu certo, o motivo aparece embaixo da barra e o botão Fechar aparece.
Function UiInstLeave
  IfAbort +2
  Return
  ; Para num quadro sem o visto (o 17 de 78: a tecla subindo depois de apertada), já que não terminou.
  SendMessage $UiKey ${UI_ACM_PLAY} 1 0x00110011
  SendMessage $UiLabel ${WM_SETTEXT} 0 "STR:$(uiFailed)"
  SendMessage $UiStatus ${WM_SETFONT} $UiFontSmall 1
  SetCtlColors $UiStatus "${UI_MUTED}" "${UI_BG}"
  ; O tipo do STATIC ocupa os 5 bits de baixo (SS_TYPEMASK): troca o tipo inteiro, não soma.
  System::Call 'user32::GetWindowLongW(p $UiStatus, i ${GWL_STYLE}) i .r2'
  IntOp $2 $2 & 0xFFFFFFE0
  IntOp $2 $2 | ${SS_CENTER}
  System::Call 'user32::SetWindowLongW(p $UiStatus, i ${GWL_STYLE}, i r2)'
  !insertmacro UiPx $R1 216
  !insertmacro UiPx $R2 40
  System::Call 'user32::SetWindowPos(p $UiStatus, p 0, i 0, i R1, i $UiW, i R2, i ${UI_SWP_NOZORDER}|${UI_SWP_NOACTIVATE})'
  ShowWindow $UiStatus ${SW_SHOW}

  ; O botão Fechar é uma imagem com o número do Cancelar (IDCANCEL) e SS_NOTIFY: o clique chega ao NSIS como
  ; Cancelar, que depois de uma falha fecha o instalador. Fica na janela de fora, por cima da página.
  !insertmacro UiPx $R1 140
  !insertmacro UiPx $R4 288
  IntOp $R3 $UiW - $R1
  IntOp $R3 $R3 / 2
  System::Call 'user32::CreateWindowExW(i 0, w "STATIC", w "", i ${WS_CHILD}|${WS_VISIBLE}|${UI_SS_BITMAP}|${SS_NOTIFY}, i R3, i R4, i 1, i 1, p $HWNDPARENT, p 2, p 0, p 0) p .r0'
  System::Call 'user32::LoadImageW(p 0, w "$PLUGINSDIR\uiCloseButton-$UiLang.bmp", i 0, i 0, i 0, i 0x10) p .r1'
  SendMessage $0 ${UI_STM_SETIMAGE} 0 $1
  ; Por cima da página também para o mouse, não só no desenho.
  System::Call 'user32::SetWindowPos(p r0, p 0, i 0, i 0, i 0, i 0, i ${UI_SWP_NOSIZE}|0x2|${UI_SWP_NOACTIVATE})'
FunctionEnd

; Caixa de marcar da última tela: a imagem e, ao lado, o texto, os dois clicáveis.
!macro UiCheck Y TEXT ON BOX LABEL
  !insertmacro UiPx $R1 230
  IntOp $R3 $UiW - $R1
  IntOp $R3 $R3 / 2
  !insertmacro UiPx $R4 ${Y}
  ${If} ${ON} = 1
    !insertmacro UiPicture $R3 $R4 "$PLUGINSDIR\check-on.bmp" ${BOX}
  ${Else}
    !insertmacro UiPicture $R3 $R4 "$PLUGINSDIR\check-off.bmp" ${BOX}
  ${EndIf}
  ${NSD_OnClick} ${BOX} UiToggle
  !insertmacro UiPx $R5 28
  IntOp $R3 $R3 + $R5
  !insertmacro UiPx $R5 3
  IntOp $R4 $R4 - $R5
  !insertmacro UiPx $R1 200
  !insertmacro UiPx $R2 24
  nsDialogs::CreateControl STATIC ${WS_CHILD}|${WS_VISIBLE}|${SS_NOTIFY}|${SS_NOPREFIX} 0 $R3 $R4 $R1 $R2 "${TEXT}"
  Pop ${LABEL}
  SendMessage ${LABEL} ${WM_SETFONT} $UiFontText 1
  SetCtlColors ${LABEL} "${UI_INK}" "${UI_BG}"
  ${NSD_OnClick} ${LABEL} UiToggle
!macroend

; 3. Pronto
Function UiFinish
  Call UiSkipPage
  !insertmacro UiNewPage
  ; O X aqui conclui como o botão: o OpenDoo já está instalado, e os atalhos marcados são criados.
  !insertmacro UiCloseX UiNext
  !insertmacro UiKey $UiPage 1 0xFFFF0000
  !insertmacro UiCenteredLabel $UiPage 158 30 "$(finishTitle)" $UiFontTitle ${UI_INK} $0

  StrCpy $UiStartMenuOn 1
  StrCpy $UiDesktopOn 1
  StrCpy $UiLaunchOn 1
  Call UiFinishDefaults

  ; As três caixas numa coluna centralizada: a caixa e, ao lado, o texto, os dois clicáveis.
  !insertmacro UiCheck 200 "$(addStartMenu)" $UiStartMenuOn $UiStartMenu $UiStartMenuText
  !insertmacro UiCheck 226 "$(addDesktop)" $UiDesktopOn $UiDesktop $UiDesktopText
  !insertmacro UiCheck 252 "$(launchApp)" $UiLaunchOn $UiLaunch $UiLaunchText

  !insertmacro UiButton uiFinishButton 292 UiNext
  !insertmacro UiDragArea
  nsDialogs::Show
FunctionEnd


; Clique numa caixa ou no texto dela: troca o estado e a imagem.
Function UiToggle
  Pop $0
  ${If} $0 == $UiStartMenu
  ${OrIf} $0 == $UiStartMenuText
    IntOp $UiStartMenuOn $UiStartMenuOn ^ 1
    StrCpy $1 $UiStartMenu
    StrCpy $2 $UiStartMenuOn
  ${ElseIf} $0 == $UiDesktop
  ${OrIf} $0 == $UiDesktopText
    IntOp $UiDesktopOn $UiDesktopOn ^ 1
    StrCpy $1 $UiDesktop
    StrCpy $2 $UiDesktopOn
  ${Else}
    IntOp $UiLaunchOn $UiLaunchOn ^ 1
    StrCpy $1 $UiLaunch
    StrCpy $2 $UiLaunchOn
  ${EndIf}
  ${If} $2 = 1
    ${NSD_SetImage} $1 "$PLUGINSDIR\check-on.bmp" $UiImage
  ${Else}
    ${NSD_SetImage} $1 "$PLUGINSDIR\check-off.bmp" $UiImage
  ${EndIf}
FunctionEnd
