#requires -Version 7.3
# A release is one explicit operation on the signing computer. Never builds an APK.
[CmdletBinding()]
param(
  [Parameter(Mandatory)][long]$RunId,
  [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{40}$')][string]$Source,
  [Parameter(Mandatory)][string]$JavaBin,
  [Parameter(Mandatory)][string]$Tools,
  [Parameter(Mandatory)][string]$Destination,
  [Parameter(Mandatory)][string]$KnownHosts,
  [Parameter(Mandatory)][ValidatePattern('^[a-z0-9_]+@[a-zA-Z0-9.-]+$')][string]$Remote,
  [ValidateSet('Release','Stage','Publish')][string]$Mode='Release'
)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
$repo='TimifiApp/timifi'
$dest=[IO.Path]::GetFullPath($Destination)
$sshOptions=@('-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o',('UserKnownHostsFile='+(Resolve-Path $KnownHosts).Path.Replace('\','/')))
$run=gh run view $RunId -R $repo --json status,conclusion,headSha,headBranch,workflowName | ConvertFrom-Json
if ($run.conclusion -ne 'success' -or $run.workflowName -ne 'Internal personal Android APK' -or
    $run.headBranch -notlike 'internal-apk-site-*' -or $run.headSha -ne $Source) { throw 'Unexpected build' }
$profile=git show ($Source+':mobile/android-release.json') | ConvertFrom-Json
$code=[int]$profile.versionCode
$version=$profile.version
if($code -lt 1 -or $version -notmatch '^\d+\.\d+\.\d+$'){throw 'Invalid release'}
$apk=Join-Path $dest 'Timifi.apk'
$json=Join-Path $dest 'latest.json'
$jar=Join-Path $Tools 'lib/apksigner.jar'
$java=Join-Path $JavaBin 'java.exe'
$keyDir=Join-Path $env:LOCALAPPDATA 'Timifi/AndroidSigning'
# Avoid signing an unexpected package or silently rotating a missing key.
if ($Mode -ne 'Publish') {
  New-Item -ItemType Directory -Path $dest -Force | Out-Null
  $inputDir=Join-Path $dest 'runner'
  gh run download $RunId -R $repo -n timifi-personal-internal -D $inputDir
  $raw=Join-Path $inputDir 'Timifi-Personal.apk'
  $want=((Get-Content (Join-Path $inputDir 'Timifi-Personal.sha256')) -split ' ')[0]
  if ((Get-FileHash $raw).Hash -ne $want) {throw 'Artifact hash mismatch'}
  $manifest=& (Join-Path $Tools 'aapt.exe') dump badging $raw
  if(!$manifest[0].StartsWith("package: name='ir.timifi.app' versionCode='$code' versionName='$version' ") -or
    !($manifest -match 'android.permission.REQUEST_INSTALL_PACKAGES') -or ($manifest -match 'application-debuggable')) {throw 'Unexpected Android profile'}
  $secret=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes((Join-Path $keyDir 'pass.dpapi')),$null,'CurrentUser')
  try {
    $env:TIMIFI_LOCAL_SIGN=[Convert]::ToBase64String($secret)
    & $java -jar $jar sign --ks (Join-Path $keyDir 'timifi.p12') --ks-key-alias timifi --ks-pass env:TIMIFI_LOCAL_SIGN --v4-signing-enabled false --out $apk $raw
  } finally {
    $env:TIMIFI_LOCAL_SIGN=$null
    [Array]::Clear($secret,0,$secret.Length)
  }
}
$verify=& $java -jar $jar verify --print-certs $apk
if(!($verify -match '^Signer #1 certificate SHA-256 digest: bdbb59b8829ff2541b20d5e5585b7e6de0290dfee228a5bd7f37802fc8325e12$')) {throw 'Signing key changed'}
$sha=(Get-FileHash $apk).Hash.ToLowerInvariant()
$tag="verify-apk-site-$code-$sha"
if ($Mode -ne 'Publish') {
  [ordered]@{ version=$version;versionCode=$code;sha256=$sha;bytes=(Get-Item $apk).Length;source=$Source } | ConvertTo-Json | Set-Content -Encoding utf8NoBOM $json
  $transfer='/tmp/timifi-apk-'+[guid]::NewGuid().ToString('N')
  ssh @sshOptions $Remote "umask 077; mkdir $transfer"
  scp @sshOptions $apk $json ($Remote+':'+$transfer+'/')
  if($LASTEXITCODE){throw 'Upload failed'}
  $meta=(Get-FileHash $json).Hash
  ssh @sshOptions $Remote "set -e; cd $transfer; echo '$sha  Timifi.apk'|sha256sum -c -; echo '$meta  latest.json'|sha256sum -c -; mkdir -p /var/www/timifi/downloads/android; cd /var/www/timifi/downloads/android; exec 9>.promote; flock 9; test ! -e $code; if test -L latest; then test $code -gt `$(readlink latest); fi; chmod 644 $transfer/Timifi.apk $transfer/latest.json; chmod 755 $transfer; mv -T $transfer $code; ln $code/Timifi.apk $code/latest.apk; ln $code/Timifi.apk $code/$code.apk; mkdir $code/check; ln $code/Timifi.apk $code/check/$code.apk; if test -L latest; then ln latest/Timifi.apk $code/check/`$(readlink latest).apk; fi; ln -s $code/check next-check-$code; mv -Tf next-check-$code check"
  if($LASTEXITCODE){throw 'Staging failed'}
  Write-Output "Staged $version. Verification tag: $tag"
  if ($Mode -eq 'Stage') {return}
  if ((git remote get-url origin) -notin @('https://github.com/TimifiApp/timifi.git','git@github.com:TimifiApp/timifi.git')) {throw 'Unexpected repository'}
  git push origin "HEAD:refs/tags/$tag"
  for($i=0;$i -lt 48;$i++){
    Start-Sleep -Seconds 15
    $lastRun=gh run list -R $repo --workflow verify-android.yml --branch $tag --limit 1 --json status | ConvertFrom-Json
    if($lastRun -and $lastRun[0].status -eq 'completed'){break}
  }
}
if ($Mode -ne 'Stage') {
  $smoke=gh run list -R $repo --workflow verify-android.yml --branch $tag --limit 1 --json conclusion,headBranch | ConvertFrom-Json
  if (!$smoke -or $smoke[0].headBranch -ne $tag -or $smoke[0].conclusion -ne 'success') {throw 'No passing Android smoke test'}
  $meta=(Get-FileHash $json).Hash
  ssh @sshOptions $Remote "set -eu; cd /var/www/timifi/downloads/android; exec 9>.promote; flock 9; echo '$sha  $code/Timifi.apk'|sha256sum -c -; echo '$meta  $code/latest.json'|sha256sum -c -; if test -L latest; then test $code -gt `$(readlink latest); fi; test `$(readlink check) = $code/check; ln -s $code next-$code; mv -Tf next-$code latest"
  if($LASTEXITCODE){throw 'Publish failed'}
  Write-Output "Published $version to the site and updater."
}
