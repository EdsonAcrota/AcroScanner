param(
    [ValidateSet("debug", "release")]
    [string]$Variant = "debug",
    [switch]$SkipWebBuild
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

$jdk = Get-ChildItem "$root\tools\jdk21" -Directory -ErrorAction SilentlyContinue |
    Where-Object { Test-Path "$($_.FullName)\bin\java.exe" } |
    Select-Object -First 1
if (-not $jdk) {
    throw "No se encontró JDK 21 en tools\jdk21. Descarga Temurin 21 y extráelo allí."
}

$env:JAVA_HOME = $jdk.FullName
$env:ANDROID_HOME = "$root\tools\android-sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"

Push-Location $root
try {
    if (-not $SkipWebBuild) {
        Write-Host "==> Build web (PWA)" -ForegroundColor Cyan
        npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw "Falló el build web" }
    }

    Write-Host "==> Capacitor sync" -ForegroundColor Cyan
    npx.cmd cap sync android
    if ($LASTEXITCODE -ne 0) { throw "Falló cap sync" }

    $task = if ($Variant -eq "release") { "assembleRelease" } else { "assembleDebug" }
    Write-Host "==> Gradle $task" -ForegroundColor Cyan
    Push-Location "$root\android"
    try {
        $incremental = "$root\android\app\build\intermediates\incremental\packageRelease"
        $outputs = if ($Variant -eq "release") {
            "$root\android\app\build\outputs\apk\release"
        } else {
            "$root\android\app\build\outputs\apk\debug"
        }

        for ($attempt = 1; $attempt -le 2; $attempt += 1) {
            .\gradlew.bat $task --console=plain --no-daemon
            if ($LASTEXITCODE -eq 0) { break }
            if ($attempt -eq 2) { throw "Falló Gradle $task" }

            # En Windows, un proceso del sistema puede retener archivos de
            # `packageRelease`; se detiene Gradle, se limpia y se reintenta.
            Write-Warning "Gradle no pudo empaquetar; limpiando archivos bloqueados y reintentando."
            .\gradlew.bat --stop | Out-Null
            Start-Sleep -Seconds 2
            Remove-Item -Recurse -Force $incremental -ErrorAction SilentlyContinue
            Remove-Item -Recurse -Force $outputs -ErrorAction SilentlyContinue
        }
    }
    finally {
        Pop-Location
    }

    $apkDir = if ($Variant -eq "release") {
        "$root\android\app\build\outputs\apk\release"
    } else {
        "$root\android\app\build\outputs\apk\debug"
    }
    $apk = Get-ChildItem $apkDir -Filter "*.apk" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if (-not $apk) { throw "No se generó ningún APK en $apkDir" }

    $outDir = "$root\artifacts\apk"
    New-Item -ItemType Directory -Force -Path $outDir | Out-Null
    $target = Join-Path $outDir "AcroScanner-$Variant-$($apk.Name)"
    Copy-Item $apk.FullName $target -Force

    $hash = (Get-FileHash $target -Algorithm SHA256).Hash.ToLowerInvariant()
    Write-Host ""
    Write-Host "APK: $target" -ForegroundColor Green
    Write-Host "SHA-256: $hash" -ForegroundColor Green
}
finally {
    Pop-Location
}
