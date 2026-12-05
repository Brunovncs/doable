# Gera a faixa à esquerda das telas de boas-vindas e de fim do instalador, com a mesma marca e nome da barra lateral
# do app. O NSIS espera 164x314 a 100%; numa tela a 125% ou 150% ele esticaria essa imagem e ela ficaria borrada.
# Por isso sai uma por escala (sidebar.bmp a 96 DPI, sidebar-120.bmp a 125%...), e o instalador escolhe a da tela
# (SidebarForDpi em installer.nsi), que o NSIS só ajusta alguns pixels.
#   pwsh scripts/installer-sidebar.ps1
Add-Type -AssemblyName System.Drawing

$dir = Join-Path $PSScriptRoot "..\src-tauri\windows"
$iconPath = (Resolve-Path (Join-Path $PSScriptRoot "..\src-tauri\icons\icon.png")).Path
$icon = [System.Drawing.Image]::FromFile($iconPath)
# A mesma frase do instalador e da loja: bundle.shortDescription no tauri.conf.json.
$tagline = (Get-Content (Join-Path $PSScriptRoot "..\src-tauri\tauri.conf.json") -Raw | ConvertFrom-Json).bundle.shortDescription

# --surface-subtle e --accent neutro do Arc (foundation.css), em sRGB.
$bg = [System.Drawing.Color]::FromArgb(245, 245, 245)
$ink = [System.Drawing.Color]::FromArgb(38, 38, 38)
$muted = [System.Drawing.Color]::FromArgb(115, 115, 115)

foreach ($dpi in 96, 120, 144, 168, 192, 240, 288) {
    $s = $dpi / 96
    $w = [int][Math]::Round(164 * $s); $h = [int][Math]::Round(314 * $s)
    $bmp = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = "AntiAlias"
    $g.InterpolationMode = "HighQualityBicubic"
    $g.PixelOffsetMode = "HighQuality"
    $g.TextRenderingHint = "AntiAliasGridFit"
    $g.Clear($bg)

    # O ícone do app (gerado de src-tauri/app-icon.svg pelo `npx tauri icon`), como .mark na barra lateral.
    $g.DrawImage($icon, [float](20 * $s), [float](38 * $s), [float](50 * $s), [float](50 * $s))

    $name = New-Object System.Drawing.Font "Segoe UI", ([float](17 * $s)), ([System.Drawing.FontStyle]::Regular), ([System.Drawing.GraphicsUnit]::Pixel)
    # A frase encolhe até caber antes da borda direita, com 8 px de folga.
    $size = 11
    do {
        $tag = New-Object System.Drawing.Font "Segoe UI", ([float]($size * $s)), ([System.Drawing.FontStyle]::Regular), ([System.Drawing.GraphicsUnit]::Pixel)
        $fits = $g.MeasureString($tagline, $tag).Width -le (164 - 23 - 8) * $s
        if (-not $fits) { $tag.Dispose(); $size -= 0.5 }
    } until ($fits)
    $g.DrawString("Doable", $name, (New-Object System.Drawing.SolidBrush $ink), [float](21 * $s), [float](98 * $s))
    $g.DrawString($tagline, $tag, (New-Object System.Drawing.SolidBrush $muted), [float](23 * $s), [float](122 * $s))

    $g.Dispose()
    $file = if ($dpi -eq 96) { "sidebar.bmp" } else { "sidebar-$dpi.bmp" }
    $out = Join-Path $dir $file
    $bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Bmp)
    $bmp.Dispose()
    "Gerado: $file ($w x $h)"
}
$icon.Dispose()
