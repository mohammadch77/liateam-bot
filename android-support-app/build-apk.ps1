$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
$bt = "$sdk\build-tools\33.0.0"
$platformJar = "$sdk\platforms\android-33\android.jar"
$buildDir = Join-Path $root "build"

$jdkBin = if (Test-Path "C:\Program Files\Android\Android Studio\jre\bin\javac.exe") {
  "C:\Program Files\Android\Android Studio\jre\bin"
} elseif (Test-Path "C:\Program Files\Java\jdk-16.0.2\bin\javac.exe") {
  "C:\Program Files\Java\jdk-16.0.2\bin"
} else {
  Split-Path -Parent (Get-Command javac).Source
}
$javaExe = Join-Path $jdkBin "java.exe"
$javacExe = Join-Path $jdkBin "javac.exe"
$keytoolExe = Join-Path $jdkBin "keytool.exe"
Write-Host "Using JDK at: $jdkBin"

if (Test-Path $buildDir) { Remove-Item -Recurse -Force $buildDir }
New-Item -ItemType Directory -Force -Path "$buildDir\res_flat","$buildDir\gen","$buildDir\classes","$buildDir\dex" | Out-Null

# Copy launcher icon from shop/public/icons/support-192.png
$iconDst = Join-Path $root "res\mipmap-xxhdpi"
New-Item -ItemType Directory -Force -Path $iconDst | Out-Null
Copy-Item -Force (Join-Path $root "..\shop\public\icons\support-192.png") (Join-Path $iconDst "ic_launcher.png")

Write-Host "1/6 Compiling Android resources (aapt2)..."
& "$bt\aapt2.exe" compile --dir (Join-Path $root "res") -o "$buildDir\res_flat\resources.zip"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "2/6 Linking APK resources & generating R.java..."
& "$bt\aapt2.exe" link `
  -o "$buildDir\unsigned.apk" `
  -I $platformJar `
  --manifest (Join-Path $root "AndroidManifest.xml") `
  --java "$buildDir\gen" `
  "$buildDir\res_flat\resources.zip"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "3/6 Compiling Java sources (JDK --release 8)..."
$javaFiles = @(Get-ChildItem -Recurse -Path (Join-Path $root "src"), "$buildDir\gen" -Filter "*.java" | ForEach-Object { $_.FullName })
& $javacExe -encoding UTF-8 --release 8 -cp $platformJar -d "$buildDir\classes" @javaFiles
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "4/6 Converting bytecode to Android DEX (d8)..."
$classFiles = @(Get-ChildItem -Recurse -Path "$buildDir\classes" -Filter "*.class" | ForEach-Object { $_.FullName })
& $javaExe -cp "$bt\lib\d8.jar" com.android.tools.r8.D8 --min-api 23 --lib $platformJar --output "$buildDir\dex" @classFiles
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "5/6 Packaging classes.dex into APK & zipaligning..."
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open("$buildDir\unsigned.apk", [System.IO.Compression.ZipArchiveMode]::Update)
[System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, "$buildDir\dex\classes.dex", "classes.dex", [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
$zip.Dispose()

& "$bt\zipalign.exe" -f -p 4 "$buildDir\unsigned.apk" "$buildDir\aligned.apk"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "6/6 Signing release APK (apksigner)..."
$keystore = Join-Path $root "avina-support-release.jks"
if (-not (Test-Path $keystore)) {
  & $keytoolExe -genkeypair -v `
    -keystore $keystore `
    -storepass "AvinaSupport2026!" `
    -keypass "AvinaSupport2026!" `
    -alias "avina_support" `
    -keyalg RSA -keysize 2048 -validity 10000 `
    -dname "CN=Avina Support, OU=Support, O=Avina, L=Tehran, C=IR"
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

$finalApk = Join-Path $buildDir "lumina-support.apk"
& $javaExe -jar "$bt\lib\apksigner.jar" sign `
  --ks $keystore `
  --ks-key-alias "avina_support" `
  --ks-pass "pass:AvinaSupport2026!" `
  --key-pass "pass:AvinaSupport2026!" `
  --out $finalApk `
  "$buildDir\aligned.apk"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

& $javaExe -jar "$bt\lib\apksigner.jar" verify --verbose $finalApk
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$dlDir = Join-Path $root "..\shop\public\downloads"
New-Item -ItemType Directory -Force -Path $dlDir | Out-Null
Copy-Item -Force $finalApk (Join-Path $dlDir "lumina-support.apk")
Copy-Item -Force $finalApk (Join-Path $dlDir "avina-support.apk")
$sizeKb = [math]::Round((Get-Item $finalApk).Length / 1024, 1)
Write-Host "SUCCESS! Built & signed APK ($sizeKb KB) -> $dlDir\lumina-support.apk"
