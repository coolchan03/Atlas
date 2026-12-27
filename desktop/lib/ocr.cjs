'use strict';
/**
 * Reads the words in a picture with the text recognition built into Windows 10 and 11 (Windows.Media.Ocr), through
 * Windows PowerShell. Nothing is downloaded: it uses the recognition languages Windows already has. It is fast (well
 * under a second a page on a typical PC) and reads printed text such as bank statements reliably; it does not read
 * handwriting well, so check payees are left to the picture model. The words come back with their boxes, grouped into
 * pieces the way the phone's text reader (ML Kit) returns them, so the app reads both the same way.
 */
const { runPs, lastJson } = require('./runps.cjs');

// Windows PowerShell 5.1 (powershell.exe) can call Windows Runtime classes; PowerShell 7 cannot, which is why runPs uses powershell.exe.
const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$arg = $env:ATLAS_ARG | ConvertFrom-Json
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1' })[0]
function Await($op, [Type]$type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
$engine = $null
if ($arg.language) { try { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new([string]$arg.language)) } catch { $engine = $null } }
if (-not $engine) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
if (-not $engine) { throw 'Windows has no text recognition language installed. Add a language with its optical character recognition part in Settings > Time and language > Language.' }
$max = [Windows.Media.Ocr.OcrEngine]::MaxImageDimension
$out = @()
foreach ($p in @($arg.paths)) {
  try {
    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync([string]$p)) ([Windows.Storage.StorageFile])
    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $tf = New-Object Windows.Graphics.Imaging.BitmapTransform
    $w = $decoder.OrientedPixelWidth; $h = $decoder.OrientedPixelHeight
    if ($w -gt $max -or $h -gt $max) {
      $scale = [Math]::Min($max / $w, $max / $h)
      $tf.ScaledWidth = [uint32][Math]::Floor($decoder.PixelWidth * $scale); $tf.ScaledHeight = [uint32][Math]::Floor($decoder.PixelHeight * $scale)
    }
    $bitmap = Await ($decoder.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8, [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied, $tf, [Windows.Graphics.Imaging.ExifOrientationMode]::RespectExifOrientation, [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage)) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    $words = New-Object System.Collections.ArrayList
    $li = 0
    foreach ($line in $result.Lines) {
      foreach ($word in $line.Words) { $r = $word.BoundingRect; [void]$words.Add(@($li, $word.Text, [int]$r.X, [int]$r.Y, [int]$r.Width, [int]$r.Height)) }
      $li++
    }
    $stream.Dispose()
    $out += @{ ok = $true; width = $bitmap.PixelWidth; height = $bitmap.PixelHeight; words = $words.ToArray() }
  } catch {
    $out += @{ ok = $false; error = $_.Exception.Message }
  }
}
Write-Output (ConvertTo-Json -InputObject @{ language = $engine.RecognizerLanguage.LanguageTag; images = $out } -Depth 6 -Compress)
`;

// Proves the Windows reader really works before the app relies on it: creates a small sample picture with the word Ok,
// runs Windows.Media.Ocr on it and reports the engine, language and installed recognition languages. The app never treats
// "this is Windows" as proof that OCR is ready.
const PROBE_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$arg = $env:ATLAS_ARG | ConvertFrom-Json
Add-Type -AssemblyName System.Runtime.WindowsRuntime, System.Drawing
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1' })[0]
function Await($op, [Type]$type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
$sample = Join-Path ([IO.Path]::GetTempPath()) ('atlas-ocr-probe-' + [guid]::NewGuid().ToString('N') + '.png')
try {
  $engine = $null
  if ($arg.language) { try { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new([string]$arg.language)) } catch { $engine = $null } }
  if (-not $engine) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
  if (-not $engine) { throw 'Windows has no text recognition language installed. Add a language with its optical character recognition part in Settings > Time and language > Language.' }
  $bmp = New-Object System.Drawing.Bitmap 360, 96
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear([System.Drawing.Color]::White)
  $font = New-Object System.Drawing.Font 'Arial', 36
  $g.DrawString('ATLAS', $font, [System.Drawing.Brushes]::Black, 20, 20)
  $g.Dispose(); $font.Dispose(); $bmp.Save($sample, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
  $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($sample)) ([Windows.Storage.StorageFile])
  $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
  $stream.Dispose()
  $read = (@($result.Lines | ForEach-Object { $_.Text }) -join ' ').Trim()
  if ($read -notmatch '(?i)atlas') { throw "Windows text recognition could not read the test picture (got '$read'). Check the OCR language for the system language in Settings > Time and language > Language." }
  $langs = @([Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages | ForEach-Object { [string]$_.LanguageTag })
  [pscustomobject]@{ ok = $true; engine = 'windows-media-ocr'; language = [string]$engine.RecognizerLanguage.LanguageTag; languages = $langs; maxImageDimension = [int][Windows.Media.Ocr.OcrEngine]::MaxImageDimension; sample = $read } | ConvertTo-Json -Depth 4 -Compress
} catch {
  $langs = @()
  try { $langs = @([Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages | ForEach-Object { [string]$_.LanguageTag }) } catch { }
  [pscustomobject]@{ ok = $false; engine = 'windows-media-ocr'; error = [string]$_.Exception.Message; languages = $langs } | ConvertTo-Json -Depth 4 -Compress
} finally {
  Remove-Item -LiteralPath $sample -ErrorAction SilentlyContinue
}
`;

/**
 * Words of one picture to pieces with boxes as fractions of the picture, one piece per run of words on a line. Windows
 * joins a whole table row into one line; a wide gap (more than about one word height) starts a new piece, so a row's
 * date, description and amount stay apart, as they do on the phone.
 */
function wordsToPieces(image) {
  const width = Number(image.width) || 0;
  const height = Number(image.height) || 0;
  if (!width || !height || !Array.isArray(image.words)) return [];
  const byLine = new Map();
  for (const w of image.words) {
    if (!Array.isArray(w) || w.length < 6 || typeof w[1] !== 'string') continue;
    const [line, text, x, y, wd, ht] = w;
    if (!byLine.has(line)) byLine.set(line, []);
    byLine.get(line).push({ text, x: Number(x), y: Number(y), w: Number(wd), h: Number(ht) });
  }
  const pieces = [];
  for (const words of byLine.values()) {
    words.sort((a, b) => a.x - b.x);
    const tall = [...words].map((w) => w.h).sort((a, b) => a - b)[Math.floor(words.length / 2)] || 1;
    let run = [];
    const flush = () => {
      if (!run.length) return;
      const left = Math.min(...run.map((w) => w.x));
      const top = Math.min(...run.map((w) => w.y));
      const right = Math.max(...run.map((w) => w.x + w.w));
      const bottom = Math.max(...run.map((w) => w.y + w.h));
      pieces.push({ text: run.map((w) => w.text).join(' '), left: left / width, top: top / height, width: (right - left) / width, height: (bottom - top) / height });
      run = [];
    };
    for (const w of words) {
      const prev = run[run.length - 1];
      if (prev && w.x - (prev.x + prev.w) > tall * 1.1) flush();
      run.push(w);
    }
    flush();
  }
  return pieces;
}

/** Reads the pictures at these real paths. Resolves one entry per path: { width, height, lines } or { error }. */
async function readPictures(paths, { language = '', run = runPs } = {}) {
  const list = (Array.isArray(paths) ? paths : [paths]).map(String).filter(Boolean).slice(0, 40);
  if (!list.length) return [];
  const result = await run(SCRIPT, { paths: list, language: String(language || '') }, { timeoutMs: 30000 + list.length * 15000 });
  const json = lastJson(result);
  const images = Array.isArray(json.images) ? json.images : json.images ? [json.images] : [];
  return list.map((_p, i) => {
    const image = images[i];
    if (!image || image.ok === false) return { error: (image && image.error) || 'The picture could not be read.' };
    return { width: image.width, height: image.height, lines: wordsToPieces(image) };
  });
}

/** True on the Windows platform. Use probe() to check that the OCR engine and a language really work. */
const available = () => process.platform === 'win32';

let cachedProbe = null;
const PROBE_CACHE_MS = 5 * 60 * 1000;

/**
 * Checks that Windows text recognition can really run: creates a small sample picture, reads it with Windows.Media.Ocr and
 * returns { ok, engine, language, languages, error }. A failure gives a plain reason instead of looking like success.
 */
async function probe({ language = '', run = runPs } = {}) {
  const wanted = String(language || '');
  const customRun = run !== runPs;
  if (!customRun && cachedProbe && cachedProbe.language === wanted && Date.now() - cachedProbe.at < PROBE_CACHE_MS) return cachedProbe.value;
  let value;
  if (!customRun && process.platform !== 'win32') {
    value = { ok: false, engine: 'windows-media-ocr', error: 'Windows text reading is only available on Windows.', code: 'OCR_PLATFORM_UNSUPPORTED' };
  } else {
    try {
      const result = await run(PROBE_SCRIPT, { language: wanted }, { timeoutMs: 30000 });
      const json = lastJson(result);
      if (!json || typeof json !== 'object') {
        value = { ok: false, engine: 'windows-media-ocr', error: 'Windows text recognition returned no answer.' };
      } else if (json.ok === true) {
        const sample = String(json.sample || '');
        if (!/atlas/i.test(sample)) {
          value = { ok: false, engine: String(json.engine || 'windows-media-ocr'), error: 'Windows text recognition did not read the test picture. Check that its OCR language matches the system language.', code: 'OCR_READ_FAILED' };
        } else {
          value = { ok: true, engine: String(json.engine || 'windows-media-ocr'), language: String(json.language || ''), ...(Array.isArray(json.languages) ? { languages: json.languages.map(String) } : {}), ...(Number(json.maxImageDimension) ? { maxImageDimension: Number(json.maxImageDimension) } : {}) };
        }
      } else {
        const message = String(json.error || 'Windows text recognition did not start.');
        const missingLanguage = /no text recognition language|no .* language installed|RecognizerLanguage/i.test(message);
        value = {
          ok: false, engine: String(json.engine || 'windows-media-ocr'), error: message,
          code: missingLanguage ? 'OCR_NO_LANGUAGE' : 'OCR_NATIVE_FAILED',
          ...(Array.isArray(json.languages) ? { languages: json.languages.map(String) } : {}),
        };
      }
    } catch (error) {
      const message = String(error && error.message || error);
      value = {
        ok: false, engine: 'windows-media-ocr', error: message,
        code: /no text recognition language|language installed/i.test(message) ? 'OCR_NO_LANGUAGE' : 'OCR_NATIVE_FAILED',
      };
    }
  }
  if (!customRun) cachedProbe = { language: wanted, at: Date.now(), value };
  return value;
}

module.exports = { readPictures, wordsToPieces, available, probe, SCRIPT, PROBE_SCRIPT };
