# ボットとサーバーを停止するPowerShellスクリプト

Write-Host "=== ボットとサーバーを停止中 ===" -ForegroundColor Yellow

# 最新のNodeプロセス（ボット）を停止
$nodeProcesses = Get-Process -Name "node" -ErrorAction SilentlyContinue | Sort-Object StartTime -Descending
if ($nodeProcesses) {
    Write-Host "`n実行中のNodeプロセス:" -ForegroundColor Cyan
    $nodeProcesses | Select-Object Id, StartTime | Format-Table
    
    $latestNode = $nodeProcesses[0]
    Write-Host "最新のNodeプロセス (ID: $($latestNode.Id)) を停止しますか？ (Y/N)" -ForegroundColor Yellow
    $response = Read-Host
    
    if ($response -eq "Y" -or $response -eq "y") {
        Stop-Process -Id $latestNode.Id -Force
        Write-Host "✓ Nodeプロセス (ID: $($latestNode.Id)) を停止しました" -ForegroundColor Green
    }
} else {
    Write-Host "Nodeプロセスが見つかりませんでした" -ForegroundColor Gray
}

# Javaプロセス（サーバー）を停止
$javaProcesses = Get-Process -Name "java" -ErrorAction SilentlyContinue | Sort-Object StartTime -Descending
if ($javaProcesses) {
    Write-Host "`n実行中のJavaプロセス:" -ForegroundColor Cyan
    $javaProcesses | Select-Object Id, StartTime | Format-Table
    
    $latestJava = $javaProcesses[0]
    Write-Host "最新のJavaプロセス (ID: $($latestJava.Id)) を停止しますか？ (Y/N)" -ForegroundColor Yellow
    $response = Read-Host
    
    if ($response -eq "Y" -or $response -eq "y") {
        Stop-Process -Id $latestJava.Id -Force
        Write-Host "✓ Javaプロセス (ID: $($latestJava.Id)) を停止しました" -ForegroundColor Green
    }
} else {
    Write-Host "Javaプロセスが見つかりませんでした" -ForegroundColor Gray
}

Write-Host "`n=== 完了 ===" -ForegroundColor Green

