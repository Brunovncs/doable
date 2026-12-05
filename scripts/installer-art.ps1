# Gera as imagens do instalador do OpenDoo (src-tauri/windows/opendoo-ui.nsh) em src-tauri/windows/art, uma por escala de
# tela (100%, 125%, 150%, 200% e 300%; 175% usa a de 150% e 250% a de 200%):
#
#   - key-<dpi>.avi: a tecla apertando, que o controle de animação do Windows (SysAnimate32) toca numa linha de
#     execução própria, então ela se mexe enquanto o NSIS copia os arquivos. O movimento é o da página de
#     demonstração: a tecla desce, o visto some, ela volta com uma mola leve e o visto se desenha; 2,6 s por volta;
#   - <texto>-<idioma>-<dpi>.bmp: os botões, com o texto lido de PortugueseBR.nsh, English.nsh e Spanish.nsh;
#   - check-on/check-off-<dpi>.bmp: as caixas de marcar; radio-on/radio-off: a escolha do idioma; close: o X.
#
# O instalador é só escuro, como a versão da tecla para fundo escuro: tecla clara, D escuro. As imagens já vêm com o
# fundo da janela, porque o NSIS não mistura transparência. A pasta art não vai para o git: o Tauri roda este script
# antes de empacotar (build > beforeBundleCommand).
#   npm run installer:art
#
# O desenho é em C# compilado na hora; no pwsh 7 o System.Drawing vem espalhado em assemblies que o Add-Type não acha
# sozinho, então o script se roda de novo no Windows PowerShell, que já vem no Windows.
if ($PSVersionTable.PSEdition -eq "Core") {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $PSCommandPath @args
    exit $LASTEXITCODE
}
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using System.Text;

public static class OpenDooArt {
    // Cores do instalador (iguais às do opendoo-ui.nsh).
    public static readonly Color Bg = Color.FromArgb(0x19, 0x19, 0x1c);
    static readonly Color BaseC = Color.FromArgb(0x6c, 0x6c, 0x75);
    static readonly Color FaceC = Color.FromArgb(0xf2, 0xf2, 0xf4);
    static readonly Color FaceDownC = Color.FromArgb(0xdc, 0xdc, 0xe1);
    static readonly Color LetterC = Color.FromArgb(0x1f, 0x1f, 0x23);
    static readonly Color Ink = Color.FromArgb(0x1f, 0x1f, 0x23);
    static readonly Color Light = Color.FromArgb(0xf2, 0xf2, 0xf4);
    static readonly Color Muted = Color.FromArgb(0xa0, 0xa0, 0xa8);
    static readonly Color Line = Color.FromArgb(0x6c, 0x6c, 0x75);

    const double Cycle = 2.6;
    const int Fps = 30;

    // Mesma curva do cubic-bezier() do CSS.
    static double Bezier(double x1, double y1, double x2, double y2, double x) {
        if (x <= 0) return 0;
        if (x >= 1) return 1;
        double t = x;
        for (int i = 0; i < 12; i++) {
            double cx = 3 * x1 * t * (1 - t) * (1 - t) + 3 * x2 * t * t * (1 - t) + t * t * t;
            double dx = 3 * x1 * (1 - t) * (1 - t) + 6 * (x2 - x1) * t * (1 - t) + 3 * (1 - x2) * t * t;
            if (Math.Abs(cx - x) < 1e-6 || dx == 0) break;
            t -= (cx - x) / dx;
            t = Math.Max(0, Math.Min(1, t));
        }
        return 3 * y1 * t * (1 - t) * (1 - t) + 3 * y2 * t * t * (1 - t) + t * t * t;
    }

    // Um trecho de keyframe: de a até b (em fração da volta), de va até vb, com a curva dada.
    static double Seg(double p, double a, double b, double va, double vb, double[] e) {
        double x = (p - a) / (b - a);
        return va + (vb - va) * Bezier(e[0], e[1], e[2], e[3], x);
    }

    static readonly double[] Ease = { .25, .1, .25, 1 };
    static readonly double[] EaseInOut = { .42, 0, .58, 1 };
    static readonly double[] EaseOut = { 0, 0, .58, 1 };
    static readonly double[] Down = { .45, 0, .7, .2 };
    static readonly double[] Spring = { .2, .75, .3, 1 };
    static readonly double[] Draw = { .65, 0, .35, 1 };

    static double CapY(double p) {
        if (p < .11) return Seg(p, 0, .11, 0, 6, Down);
        if (p < .20) return 6;
        if (p < .36) return Seg(p, .20, .36, 6, -1.3, Spring);
        if (p < .47) return Seg(p, .36, .47, -1.3, .35, EaseInOut);
        if (p < .56) return Seg(p, .47, .56, .35, 0, EaseOut);
        return 0;
    }

    // 0 = face normal, 1 = face apertada.
    static double FaceDown(double p) {
        if (p < .11) return Seg(p, 0, .11, 0, 1, Ease);
        if (p < .20) return 1;
        if (p < .30) return Seg(p, .20, .30, 1, 0, Ease);
        return 0;
    }

    // Quanto do visto aparece (0 a 1) e com que opacidade.
    static void Check(double p, out double drawn, out double alpha) {
        drawn = 1; alpha = 1;
        if (p < .04) return;
        if (p < .10) { alpha = Seg(p, .04, .10, 1, 0, Ease); return; }
        if (p < .23) { alpha = 0; return; }
        if (p < .24) { alpha = Seg(p, .23, .24, 0, 1, Ease); drawn = Seg(p, .23, .24, 0, .02, Ease); return; }
        if (p < .48) { drawn = Seg(p, .24, .48, .02, 1, Draw); return; }
    }

    static Color Mix(Color a, Color b, double t) {
        return Color.FromArgb(
            (int)Math.Round(a.R + (b.R - a.R) * t),
            (int)Math.Round(a.G + (b.G - a.G) * t),
            (int)Math.Round(a.B + (b.B - a.B) * t));
    }

    static GraphicsPath Round(float x, float y, float w, float h, float r) {
        var g = new GraphicsPath();
        float d = r * 2;
        g.AddArc(x, y, d, d, 180, 90);
        g.AddArc(x + w - d, y, d, d, 270, 90);
        g.AddArc(x + w - d, y + h - d, d, d, 0, 90);
        g.AddArc(x, y + h - d, d, d, 90, 90);
        g.CloseFigure();
        return g;
    }

    static Graphics Canvas(Bitmap bmp) {
        var g = Graphics.FromImage(bmp);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
        g.Clear(Bg);
        return g;
    }

    // O quadro mostra o viewBox de 4 a 96 (92 unidades): sobra espaço para a mola subir acima da posição normal.
    const float ViewMin = 4, ViewSize = 92;

    static Bitmap Frame(int size, double p) {
        var bmp = new Bitmap(size, size, PixelFormat.Format24bppRgb);
        using (var g = Canvas(bmp)) {
            float s = size / ViewSize;
            g.ScaleTransform(s, s);
            g.TranslateTransform(-ViewMin, -ViewMin);

            using (var b = new SolidBrush(BaseC)) using (var path = Round(6, 14, 88, 80, 22)) g.FillPath(b, path);

            g.TranslateTransform(0, (float)CapY(p));
            Color face = Mix(FaceC, FaceDownC, FaceDown(p));
            using (var b = new SolidBrush(face)) using (var path = Round(6, 6, 88, 80, 22)) g.FillPath(b, path);

            using (var d = new GraphicsPath()) {
                d.AddLine(30, 22, 48, 22);
                d.AddArc(24, 22, 48, 48, -90, 180);
                d.AddLine(48, 70, 30, 70);
                d.CloseFigure();
                using (var b = new SolidBrush(LetterC)) g.FillPath(b, d);
            }

            double drawn, alpha;
            Check(p, out drawn, out alpha);
            if (alpha > 0.004 && drawn > 0) {
                double l1 = Math.Sqrt(8 * 8 + 8 * 8), l2 = Math.Sqrt(14 * 14 + 16 * 16);
                double len = (l1 + l2) * drawn;
                var line = new List<PointF> { new PointF(37, 46) };
                if (len <= l1) {
                    double t = len / l1;
                    line.Add(new PointF((float)(37 + 8 * t), (float)(46 + 8 * t)));
                } else {
                    double t = (len - l1) / l2;
                    line.Add(new PointF(45, 54));
                    line.Add(new PointF((float)(45 + 14 * t), (float)(54 - 16 * t)));
                }
                // O visto é recortado da letra: tem a cor da face por cima do D.
                using (var pen = new Pen(Mix(LetterC, face, alpha), 7)) {
                    pen.StartCap = LineCap.Round; pen.EndCap = LineCap.Round; pen.LineJoin = LineJoin.Round;
                    g.DrawLines(pen, line.ToArray());
                }
            }
        }
        return bmp;
    }

    static byte[] Dib(Bitmap bmp) {
        int w = bmp.Width, h = bmp.Height, stride = (w * 3 + 3) & ~3;
        var data = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
        var outp = new byte[stride * h];
        var row = new byte[Math.Abs(data.Stride)];
        for (int y = 0; y < h; y++) {
            System.Runtime.InteropServices.Marshal.Copy(data.Scan0 + y * data.Stride, row, 0, row.Length);
            Array.Copy(row, 0, outp, (h - 1 - y) * stride, w * 3);   // DIB: de baixo para cima
        }
        bmp.UnlockBits(data);
        return outp;
    }

    static void Four(BinaryWriter w, string s) { w.Write(Encoding.ASCII.GetBytes(s)); }

    static void Patch(BinaryWriter w, long at) {
        long end = w.BaseStream.Position;
        w.BaseStream.Position = at;
        w.Write((int)(end - at - 4));
        w.BaseStream.Position = end;
    }

    // AVI sem compressão, 24 bits, um quadro por chunk '00db', com índice.
    public static void Key(string file, int size) {
        int frames = (int)Math.Round(Cycle * Fps);
        var dibs = new List<byte[]>();
        for (int i = 0; i < frames; i++) using (var f = Frame(size, (double)i / frames)) dibs.Add(Dib(f));
        int frameBytes = dibs[0].Length;

        using (var fs = File.Create(file)) using (var w = new BinaryWriter(fs)) {
            Four(w, "RIFF"); long riffSize = fs.Position; w.Write(0); Four(w, "AVI ");

            Four(w, "LIST"); long hdrlSize = fs.Position; w.Write(0); Four(w, "hdrl");
            Four(w, "avih"); w.Write(56);
            w.Write(1000000 / Fps); w.Write(frameBytes * Fps); w.Write(0); w.Write(0x10);
            w.Write(frames); w.Write(0); w.Write(1); w.Write(frameBytes); w.Write(size); w.Write(size);
            w.Write(0); w.Write(0); w.Write(0); w.Write(0);

            Four(w, "LIST"); long strlSize = fs.Position; w.Write(0); Four(w, "strl");
            Four(w, "strh"); w.Write(56);
            Four(w, "vids"); Four(w, "DIB "); w.Write(0); w.Write((short)0); w.Write((short)0); w.Write(0);
            w.Write(1); w.Write(Fps); w.Write(0); w.Write(frames); w.Write(frameBytes); w.Write(-1); w.Write(0);
            w.Write((short)0); w.Write((short)0); w.Write((short)size); w.Write((short)size);
            Four(w, "strf"); w.Write(40);
            w.Write(40); w.Write(size); w.Write(size); w.Write((short)1); w.Write((short)24); w.Write(0);
            w.Write(frameBytes); w.Write(0); w.Write(0); w.Write(0); w.Write(0);
            Patch(w, strlSize); Patch(w, hdrlSize);

            Four(w, "LIST"); long moviSize = fs.Position; w.Write(0); long movi = fs.Position; Four(w, "movi");
            var offsets = new List<int>();
            foreach (var d in dibs) {
                offsets.Add((int)(fs.Position - movi));
                Four(w, "00db"); w.Write(d.Length); w.Write(d);
            }
            Patch(w, moviSize);

            Four(w, "idx1"); w.Write(16 * frames);
            foreach (var o in offsets) { Four(w, "00db"); w.Write(0x10); w.Write(o); w.Write(frameBytes); }
            Patch(w, riffSize);
        }
    }

    // Botão claro e arredondado, com o texto escuro no meio. 140 x 36 a 100%.
    public static void Button(string file, string text, float s) {
        int w = (int)Math.Round(140 * s), h = (int)Math.Round(36 * s);
        using (var bmp = new Bitmap(w, h, PixelFormat.Format24bppRgb)) {
            using (var g = Canvas(bmp)) {
                using (var b = new SolidBrush(Light)) using (var path = Round(.5f, .5f, w - 1, h - 1, 10 * s)) g.FillPath(b, path);
                using (var font = new Font("Segoe UI Semibold", 14 * s, FontStyle.Regular, GraphicsUnit.Pixel))
                using (var b = new SolidBrush(Ink))
                using (var fmt = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center }) {
                    g.DrawString(text, font, b, new RectangleF(0, -.5f * s, w, h), fmt);
                }
            }
            bmp.Save(file, ImageFormat.Bmp);
        }
    }

    // Caixa de marcar, 18 x 18 a 100%: marcada é clara com o visto escuro, desmarcada é só o contorno.
    public static void CheckBox(string file, bool on, float s) {
        int n = (int)Math.Round(18 * s);
        using (var bmp = new Bitmap(n, n, PixelFormat.Format24bppRgb)) {
            using (var g = Canvas(bmp)) {
                float r = 5 * s;
                if (on) {
                    using (var b = new SolidBrush(Light)) using (var path = Round(.5f, .5f, n - 1, n - 1, r)) g.FillPath(b, path);
                    using (var pen = new Pen(Ink, 2 * s)) {
                        pen.StartCap = LineCap.Round; pen.EndCap = LineCap.Round; pen.LineJoin = LineJoin.Round;
                        g.DrawLines(pen, new[] { new PointF(5 * s, 9.2f * s), new PointF(7.8f * s, 12 * s), new PointF(13 * s, 6.4f * s) });
                    }
                } else {
                    float t = 1.5f * s;
                    using (var pen = new Pen(Line, t)) using (var path = Round(t / 2 + .5f, t / 2 + .5f, n - t - 1, n - t - 1, r)) g.DrawPath(pen, path);
                }
            }
            bmp.Save(file, ImageFormat.Bmp);
        }
    }

    // Opção de uma escolha só, 18 x 18 a 100%: o círculo e, marcada, o miolo claro.
    public static void Radio(string file, bool on, float s) {
        int n = (int)Math.Round(18 * s);
        using (var bmp = new Bitmap(n, n, PixelFormat.Format24bppRgb)) {
            using (var g = Canvas(bmp)) {
                float t = 1.5f * s;
                using (var pen = new Pen(on ? Light : Line, t)) g.DrawEllipse(pen, t / 2 + .5f, t / 2 + .5f, n - t - 1, n - t - 1);
                if (on) {
                    float d = 8 * s, o = (n - d) / 2f;
                    using (var b = new SolidBrush(Light)) g.FillEllipse(b, o, o, d, d);
                }
            }
            bmp.Save(file, ImageFormat.Bmp);
        }
    }

    // O X de fechar a janela, numa área de 32 x 32 a 100%.
    public static void Close(string file, float s) {
        int n = (int)Math.Round(32 * s);
        using (var bmp = new Bitmap(n, n, PixelFormat.Format24bppRgb)) {
            using (var g = Canvas(bmp)) {
                float a = 11 * s, b = 21 * s;
                using (var pen = new Pen(Muted, 1.4f * s)) {
                    pen.StartCap = LineCap.Round; pen.EndCap = LineCap.Round;
                    g.DrawLine(pen, a, a, b, b);
                    g.DrawLine(pen, b, a, a, b);
                }
            }
            bmp.Save(file, ImageFormat.Bmp);
        }
    }
}
'@

$windows = Join-Path $PSScriptRoot "..\src-tauri\windows"
$dir = if ($args[0]) { $args[0] } else { Join-Path $windows "art" }
New-Item -ItemType Directory -Force $dir | Out-Null
$dir = (Resolve-Path $dir).Path

# Os textos dos botões vêm dos arquivos de idioma do instalador, para não haver duas cópias.
$buttons = "uiContinueButton", "uiInstallButton", "uiUpdateButton", "uiFinishButton", "uiCloseButton"
$langs = @{ pt = "PortugueseBR.nsh"; en = "English.nsh"; es = "Spanish.nsh" }
$texts = @{}
foreach ($lang in $langs.Keys) {
    $file = Join-Path $windows $langs[$lang]
    foreach ($key in $buttons) {
        $line = Get-Content $file -Encoding UTF8 | Where-Object { $_ -match "^LangString $key \S+ `"(.*)`"" } | Select-Object -First 1
        if (-not $line) { throw "Falta $key em $($langs[$lang])" }
        $null = $line -match "^LangString $key \S+ `"(.*)`""
        $texts["$key-$lang"] = $Matches[1]
    }
}

foreach ($dpi in 96, 120, 144, 192, 288) {
    $s = [float]($dpi / 96)
    [OpenDooArt]::Key((Join-Path $dir "key-$dpi.avi"), [int][Math]::Round(96 * $s))
    foreach ($name in $texts.Keys) { [OpenDooArt]::Button((Join-Path $dir "$name-$dpi.bmp"), $texts[$name], $s) }
    [OpenDooArt]::CheckBox((Join-Path $dir "check-on-$dpi.bmp"), $true, $s)
    [OpenDooArt]::CheckBox((Join-Path $dir "check-off-$dpi.bmp"), $false, $s)
    [OpenDooArt]::Radio((Join-Path $dir "radio-on-$dpi.bmp"), $true, $s)
    [OpenDooArt]::Radio((Join-Path $dir "radio-off-$dpi.bmp"), $false, $s)
    [OpenDooArt]::Close((Join-Path $dir "close-$dpi.bmp"), $s)
}
"Imagens do instalador em $dir ($((Get-ChildItem $dir).Count) arquivos)"
