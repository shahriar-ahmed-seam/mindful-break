# tools/make-icons.ps1
# Generates Mindful Break icons (16/32/48/128 px) as PNGs using GDI+.
# A calming teal-to-sky gradient rounded square with a white leaf glyph.

Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = 'Stop'
$outDir = Join-Path $PSScriptRoot '..\icons'
$outDir = (Resolve-Path $outDir).Path

function New-Icon([int]$S) {
    $bmp = New-Object System.Drawing.Bitmap($S, $S)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

    # Rounded square background with diagonal gradient.
    $radius = [Math]::Max(2, [int]($S * 0.22))
    $rect = New-Object System.Drawing.Rectangle(0, 0, $S, $S)
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $radius * 2
    $path.AddArc(0, 0, $d, $d, 180, 90)
    $path.AddArc($S - $d, 0, $d, $d, 270, 90)
    $path.AddArc($S - $d, $S - $d, $d, $d, 0, 90)
    $path.AddArc(0, $S - $d, $d, $d, 90, 90)
    $path.CloseFigure()

    $c1 = [System.Drawing.Color]::FromArgb(255, 13, 148, 136)   # teal  #0d9488
    $c2 = [System.Drawing.Color]::FromArgb(255, 14, 165, 233)   # sky   #0ea5e9
    $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, $c1, $c2, 45.0)
    $g.FillPath($brush, $path)

    # Leaf glyph (white) along the diagonal.
    $leaf = New-Object System.Drawing.Drawing2D.GraphicsPath
    $bottom = New-Object System.Drawing.PointF([single]($S * 0.30), [single]($S * 0.74))
    $top    = New-Object System.Drawing.PointF([single]($S * 0.72), [single]($S * 0.28))
    $cA1 = New-Object System.Drawing.PointF([single]($S * 0.30), [single]($S * 0.40))
    $cA2 = New-Object System.Drawing.PointF([single]($S * 0.56), [single]($S * 0.28))
    $cB1 = New-Object System.Drawing.PointF([single]($S * 0.46), [single]($S * 0.72))
    $cB2 = New-Object System.Drawing.PointF([single]($S * 0.74), [single]($S * 0.58))
    $leaf.AddBezier($bottom, $cA1, $cA2, $top)
    $leaf.AddBezier($top, $cB2, $cB1, $bottom)
    $leaf.CloseFigure()

    $white = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 255, 255, 255))
    $g.FillPath($white, $leaf)

    # Midrib vein (semi-transparent teal) for definition at larger sizes.
    if ($S -ge 32) {
        $penW = [single][Math]::Max(1.0, $S * 0.025)
        $vein = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(150, 13, 148, 136), $penW)
        $vein.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
        $vein.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
        $g.DrawLine($vein,
            [single]($S * 0.34), [single]($S * 0.70),
            [single]($S * 0.68), [single]($S * 0.32))
        $vein.Dispose()
    }

    $brush.Dispose(); $white.Dispose(); $path.Dispose(); $leaf.Dispose(); $g.Dispose()

    $outPath = Join-Path $outDir ("icon{0}.png" -f $S)
    $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Write-Host "Wrote $outPath"
}

foreach ($size in 16, 32, 48, 128) { New-Icon $size }
Write-Host "Done."
