[CmdletBinding()]
param(
    [string]$Repo    = "deniskur8/bae-test-gen-ai",
    [string]$Branch  = "main",
    [string]$Message = "Update from BAE laptop",
    [string]$Proxy   = "http://10.15.182.1:3128"
)

$ErrorActionPreference = "Stop"
if (-not $env:HTTPS_PROXY) { $env:HTTPS_PROXY = $Proxy }
if (-not $env:HTTP_PROXY)  { $env:HTTP_PROXY  = $Proxy }

Write-Host "Fetching origin/$Branch..." -ForegroundColor Cyan
$ErrorActionPreference = "Continue"
git fetch origin $Branch 2>&1 | Out-Null
$fetchExit = $LASTEXITCODE
$ErrorActionPreference = "Stop"
if ($fetchExit -ne 0) { throw "git fetch failed (exit $fetchExit)" }

$parentSha     = (git rev-parse "origin/$Branch").Trim()
$parentTreeSha = (git rev-parse "origin/${Branch}^{tree}").Trim()
Write-Host "  parent commit: $parentSha"
Write-Host "  parent tree:   $parentTreeSha"

$remoteBlobs = @{}
git ls-tree -r "origin/$Branch" | ForEach-Object {
    if ($_ -match '^\S+\s+blob\s+(\S+)\t(.+)$') { $remoteBlobs[$Matches[2]] = $Matches[1] }
}

$localFiles = @(git ls-files)
$localBlobs = @{}
if ($localFiles.Count -gt 0) {
    $shas = $localFiles | git hash-object --stdin-paths
    for ($i = 0; $i -lt $localFiles.Count; $i++) {
        $localBlobs[$localFiles[$i]] = $shas[$i].Trim()
    }
}

$toUpload = @($localBlobs.Keys | Where-Object {
    -not $remoteBlobs.ContainsKey($_) -or $remoteBlobs[$_] -ne $localBlobs[$_]
})
$toDelete = @($remoteBlobs.Keys | Where-Object { -not $localBlobs.ContainsKey($_) })

Write-Host "  local: $($localFiles.Count)  remote: $($remoteBlobs.Count)  upload: $($toUpload.Count)  delete: $($toDelete.Count)"

if ($toUpload.Count -eq 0 -and $toDelete.Count -eq 0) {
    Write-Host "Nothing to push." -ForegroundColor Yellow
    return
}

$treeEntries = @()
$i = 0
foreach ($file in $toUpload) {
    $i++
    Write-Host "  [$i/$($toUpload.Count)] upload $file" -ForegroundColor DarkGray
    $bytes = [System.IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $file))
    $b64   = [System.Convert]::ToBase64String($bytes)
    $tmp   = [System.IO.Path]::GetTempFileName()
    $json = @{ content = $b64; encoding = "base64" } | ConvertTo-Json -Compress
    [System.IO.File]::WriteAllText($tmp, $json, [System.Text.UTF8Encoding]::new($false))
    $blobSha = gh api "repos/$Repo/git/blobs" -X POST --input $tmp --jq '.sha'
    $apiExit = $LASTEXITCODE
    Remove-Item -LiteralPath $tmp
    if ($apiExit -ne 0 -or [string]::IsNullOrWhiteSpace($blobSha)) { throw "blob upload failed for $file (exit $apiExit, sha='$blobSha')" }
    $treeEntries += @{ path = ($file -replace '\\','/'); mode = "100644"; type = "blob"; sha = $blobSha.Trim() }
}
foreach ($file in $toDelete) {
    $treeEntries += @{ path = ($file -replace '\\','/'); mode = "100644"; type = "blob"; sha = $null }
}

Write-Host "Creating tree (base_tree=$parentTreeSha)..." -ForegroundColor Cyan
$tmp = [System.IO.Path]::GetTempFileName()
$json = @{ base_tree = $parentTreeSha; tree = $treeEntries } | ConvertTo-Json -Depth 4 -Compress
[System.IO.File]::WriteAllText($tmp, $json, [System.Text.UTF8Encoding]::new($false))
$treeSha = (gh api "repos/$Repo/git/trees" -X POST --input $tmp --jq '.sha').Trim()
Remove-Item -LiteralPath $tmp

if ($treeSha -eq $parentTreeSha) {
    Write-Host "Tree unchanged; nothing to commit." -ForegroundColor Yellow
    return
}

Write-Host "Creating commit..." -ForegroundColor Cyan
$tmp = [System.IO.Path]::GetTempFileName()
$json = @{ message = $Message; tree = $treeSha; parents = @($parentSha) } | ConvertTo-Json -Compress
[System.IO.File]::WriteAllText($tmp, $json, [System.Text.UTF8Encoding]::new($false))
$commitSha = (gh api "repos/$Repo/git/commits" -X POST --input $tmp --jq '.sha').Trim()
Remove-Item -LiteralPath $tmp

$currentRemoteSha = (gh api "repos/$Repo/git/ref/heads/$Branch" --jq '.object.sha').Trim()
if ($currentRemoteSha -ne $parentSha) {
    throw "Remote $Branch moved ($parentSha -> $currentRemoteSha) during push. Re-run after 'git fetch'."
}

Write-Host "Updating ref (fast-forward only)..." -ForegroundColor Cyan
gh api "repos/$Repo/git/refs/heads/$Branch" -X PATCH -f "sha=$commitSha" | Out-Null
git update-ref "refs/remotes/origin/$Branch" $commitSha

Write-Host "Done. Pushed $($toUpload.Count) file(s), deleted $($toDelete.Count) (commit $commitSha)" -ForegroundColor Green
