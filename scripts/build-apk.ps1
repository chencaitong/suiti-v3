param(
    [string]$Sdk = $(if ($env:ANDROID_HOME) { $env:ANDROID_HOME } elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } else { '' }),
    [string]$JavaHome = $(if ($env:JAVA_HOME) { $env:JAVA_HOME } else { 'C:/Program Files/Java/jdk-21.0.11' }),
    [string]$KeystorePass = $(if ($env:SUITI_KEYSTORE_PASS) { $env:SUITI_KEYSTORE_PASS } else { 'suiti-local-dev' })
)
$ErrorActionPreference = 'Stop'

if (-not $Sdk -or -not (Test-Path $Sdk)) {
    throw 'Android SDK not found. Set $env:ANDROID_HOME or pass -Sdk <path>.'
}

$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$shellDir = Join-Path $root 'apps/android-shell'
$distDir = Join-Path $root 'apps/mobile/dist'
$outputsDir = Join-Path $root 'outputs'
$androidJar = Join-Path $Sdk 'platforms/android-36/android.jar'
$buildTools = Join-Path $Sdk 'build-tools/36.0.0'
$jdkBin = Join-Path $JavaHome 'bin'
$env:JAVA_HOME = $JavaHome

New-Item -ItemType Directory -Force $outputsDir, (Join-Path $shellDir 'build/classes'), (Join-Path $shellDir 'build/dex'), (Join-Path $shellDir 'res/drawable') | Out-Null

$buildDir = Join-Path $shellDir 'build'
$resZip = Join-Path $buildDir 'resources.zip'
$baseApk = Join-Path $buildDir 'base.apk'
$alignedApk = Join-Path $buildDir 'aligned.apk'
$classesDir = Join-Path $buildDir 'classes'
$classesJar = Join-Path $buildDir 'classes.jar'
$dexDir = Join-Path $buildDir 'dex'
$keystore = Join-Path $shellDir 'suiti-v3-release.jks'
$outApk = Join-Path $outputsDir 'Suiti-v3-Android8.apk'

# Clean previous build intermediates
Remove-Item $resZip, $baseApk, $alignedApk, $classesJar, $outApk -ErrorAction SilentlyContinue
Get-ChildItem $classesDir -Recurse -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force
Get-ChildItem $dexDir -Recurse -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force

Write-Host '[1/6] Compiling Android resources with aapt2...'
& "$buildTools/aapt2.exe" compile --dir (Join-Path $shellDir 'res') -o $resZip
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed ($LASTEXITCODE)" }

Write-Host '[2/6] Linking APK and bundling offline web assets (1177 questions + 414 images)...'
& "$buildTools/aapt2.exe" link -o $baseApk -I $androidJar --manifest (Join-Path $shellDir 'AndroidManifest.xml') -A $distDir $resZip
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed ($LASTEXITCODE)" }

Write-Host '[3/6] Compiling MainActivity.java (Java 8 bytecode)...'
& "$jdkBin/javac.exe" -encoding UTF-8 --release 8 -classpath $androidJar -d $classesDir (Join-Path $shellDir 'src/com/suiti/anatomy/v3/MainActivity.java')
if ($LASTEXITCODE -ne 0) { throw "javac failed ($LASTEXITCODE)" }

& "$jdkBin/jar.exe" cf $classesJar -C $classesDir .
if ($LASTEXITCODE -ne 0) { throw "jar failed ($LASTEXITCODE)" }

Write-Host '[4/6] Dexing with d8 (min-api 26 / Android 8.0)...'
& "$jdkBin/java.exe" -cp "$buildTools/lib/d8.jar" com.android.tools.r8.D8 --lib $androidJar --min-api 26 --output $dexDir $classesJar
if ($LASTEXITCODE -ne 0) { throw "d8 failed ($LASTEXITCODE)" }

& "$jdkBin/jar.exe" uf $baseApk -C $dexDir classes.dex
if ($LASTEXITCODE -ne 0) { throw "jar uf classes.dex failed ($LASTEXITCODE)" }

Write-Host '[4.5/6] Normalizing APK ZIP entry paths & storing resources.arsc uncompressed...'
$normApk = Join-Path $buildDir 'normalized.apk'
Remove-Item $normApk -ErrorAction SilentlyContinue
& "$jdkBin/java.exe" (Join-Path $PSScriptRoot 'NormalizeApk.java') $baseApk $normApk
if ($LASTEXITCODE -ne 0) { throw "NormalizeApk failed ($LASTEXITCODE)" }
Move-Item $normApk $baseApk -Force

Write-Host '[5/6] Aligning and signing APK...'
& "$buildTools/zipalign.exe" -f -p 4 $baseApk $alignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign failed ($LASTEXITCODE)" }
& "$buildTools/zipalign.exe" -c 4 $alignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign verification failed ($LASTEXITCODE)" }

if (!(Test-Path $keystore)) {
    & "$jdkBin/keytool.exe" -genkeypair -noprompt -storetype PKCS12 -keystore $keystore -storepass $KeystorePass -alias suiti-v3 -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=Suiti Study'
    if ($LASTEXITCODE -ne 0) { throw "keytool failed ($LASTEXITCODE)" }
}

& "$jdkBin/java.exe" -jar "$buildTools/lib/apksigner.jar" sign --ks $keystore --ks-key-alias suiti-v3 --ks-pass "pass:$KeystorePass" --out $outApk $alignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner sign failed ($LASTEXITCODE)" }

Write-Host '[6/6] Verifying APK signature and metadata...'
& "$jdkBin/java.exe" -jar "$buildTools/lib/apksigner.jar" verify --verbose $outApk
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed ($LASTEXITCODE)" }

& "$buildTools/aapt.exe" dump badging $outApk | Select-String -Pattern '^package:|^sdkVersion:|^targetSdkVersion:|^application-label:|^launchable-activity:'

$sizeMB = [Math]::Round((Get-Item $outApk).Length / 1MB, 2)
Write-Host "SUCCESS: $outApk ($sizeMB MB)"
