# Génère les icônes PNG de l'application (couleurs PFS). Lancer : powershell -File scripts\icones.ps1
Add-Type -AssemblyName System.Drawing
$dest = Join-Path $PSScriptRoot '..\app\icones'
$vert = [System.Drawing.ColorTranslator]::FromHtml('#1A5C2A')
$brun = [System.Drawing.ColorTranslator]::FromHtml('#C66030')
$vertc = [System.Drawing.ColorTranslator]::FromHtml('#EAF2EB')

function New-Icone([int]$taille, [string]$nom, [bool]$plein) {
  $bmp = New-Object System.Drawing.Bitmap $taille, $taille
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'AntiAliasGridFit'
  $g.Clear([System.Drawing.Color]::Transparent)
  $k = $taille / 512.0
  if ($plein) {
    $g.FillRectangle((New-Object System.Drawing.SolidBrush $vert), 0, 0, $taille, $taille)
    $e = 0.8   # zone sûre des icônes « maskable »
  } else {
    $r = 96 * $k; $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    $p.AddArc(0, 0, 2*$r, 2*$r, 180, 90); $p.AddArc($taille-2*$r, 0, 2*$r, 2*$r, 270, 90)
    $p.AddArc($taille-2*$r, $taille-2*$r, 2*$r, 2*$r, 0, 90); $p.AddArc(0, $taille-2*$r, 2*$r, 2*$r, 90, 90); $p.CloseFigure()
    $g.FillPath((New-Object System.Drawing.SolidBrush $vert), $p)
    $e = 1.0
  }
  $c = $taille / 2.0; $s = $k * $e
  $fmt = New-Object System.Drawing.StringFormat; $fmt.Alignment = 'Center'; $fmt.LineAlignment = 'Center'
  $f1 = New-Object System.Drawing.Font 'Segoe UI', ([float](150 * $s)), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $g.DrawString('PFS', $f1, [System.Drawing.Brushes]::White, (New-Object System.Drawing.RectangleF 0, ($c - 210*$s), $taille, (220*$s)), $fmt)
  $g.FillRectangle((New-Object System.Drawing.SolidBrush $brun), ($c - 144*$s), ($c + 30*$s), (288*$s), (26*$s))
  $f2 = New-Object System.Drawing.Font 'Segoe UI', ([float](56 * $s)), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $g.DrawString('NHLA', $f2, (New-Object System.Drawing.SolidBrush $vertc), (New-Object System.Drawing.RectangleF 0, ($c + 70*$s), $taille, (100*$s)), $fmt)
  $g.Dispose()
  $bmp.Save((Join-Path $dest $nom), [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
}

New-Icone 192 'icone-192.png' $false
New-Icone 512 'icone-512.png' $false
New-Icone 512 'icone-maskable-512.png' $true
New-Icone 180 'apple-touch-icon.png' $true   # iPhone arrondit lui-même les coins
Write-Output 'Icônes créées.'
