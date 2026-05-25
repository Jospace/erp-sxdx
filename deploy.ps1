#Requires -Version 5.1
<#
.SYNOPSIS
    ERP 库存助手 - Windows Server 一键部署脚本
.DESCRIPTION
    自动完成环境检查、代码拉取、构建、Nginx配置、服务启动等全部部署步骤
.NOTES
    运行方式: 右键 → 使用 PowerShell 运行
    或者: PowerShell -ExecutionPolicy Bypass -File deploy.ps1
#>

# ───────────────────────────────────────────────
# 配置项（根据你的实际情况修改）
# ───────────────────────────────────────────────
$Config = @{
    # Git 仓库地址
    GitRepoUrl = "https://github.com/Jospace/erp-sxdx.git"

    # 项目部署目录
    ProjectDir = "C:\projects\erp-sxdx"

    # Nginx 安装目录
    NginxDir = "C:\nginx"

    # 前端端口（Nginx 监听）
    FrontPort = 80

    # 后端端口
    BackPort = 3001

    # PM2 进程名称
    Pm2Name = "erp-server"
}

# ───────────────────────────────────────────────
# 颜色输出函数
# ───────────────────────────────────────────────
function Write-Info($msg) { Write-Host "[INFO] $msg" -ForegroundColor Cyan }
function Write-Success($msg) { Write-Host "[OK] $msg" -ForegroundColor Green }
function Write-Warn($msg) { Write-Host "[WARN] $msg" -ForegroundColor Yellow }
function Write-Error($msg) { Write-Host "[ERROR] $msg" -ForegroundColor Red }
function Write-Step($step, $total, $msg) {
    Write-Host ""
    Write-Host "========================================" -ForegroundColor Blue
    Write-Host " 步骤 $step / $total : $msg" -ForegroundColor Blue
    Write-Host "========================================" -ForegroundColor Blue
}

# ───────────────────────────────────────────────
# 检查命令是否存在
# ───────────────────────────────────────────────
function Test-Command($cmd) {
    return [bool](Get-Command -Name $cmd -ErrorAction SilentlyContinue)
}

# ───────────────────────────────────────────────
# 检查端口是否被占用
# ───────────────────────────────────────────────
function Test-PortInUse($port) {
    $connection = Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue
    return $null -ne $connection
}

# ───────────────────────────────────────────────
# 步骤 1: 检查环境
# ───────────────────────────────────────────────
function Step-CheckEnvironment {
    Write-Step 1 7 "检查运行环境"

    $allOk = $true

    # 检查 Node.js
    if (Test-Command "node") {
        $nodeVersion = node -v
        Write-Success "Node.js 已安装: $nodeVersion"
    } else {
        Write-Error "Node.js 未安装！"
        Write-Info "请下载安装: https://nodejs.org/dist/v20.17.0/node-v20.17.0-x64.msi"
        $allOk = $false
    }

    # 检查 npm
    if (Test-Command "npm") {
        $npmVersion = npm -v
        Write-Success "npm 已安装: v$npmVersion"
    } else {
        Write-Error "npm 未安装！"
        $allOk = $false
    }

    # 检查 Git
    if (Test-Command "git") {
        $gitVersion = git --version
        Write-Success "Git 已安装: $gitVersion"
    } else {
        Write-Error "Git 未安装！"
        Write-Info "请下载安装: https://git-scm.com/download/win"
        $allOk = $false
    }

    # 检查 PM2
    if (Test-Command "pm2") {
        Write-Success "PM2 已安装"
    } else {
        Write-Warn "PM2 未安装，正在自动安装..."
        npm install -g pm2
        if (Test-Command "pm2") {
            Write-Success "PM2 安装成功"
        } else {
            Write-Error "PM2 安装失败，请手动运行: npm install -g pm2"
            $allOk = $false
        }
    }

    # 检查 Nginx
    $nginxExe = Join-Path $Config.NginxDir "nginx.exe"
    if (Test-Path $nginxExe) {
        Write-Success "Nginx 已安装: $($Config.NginxDir)"
    } else {
        Write-Error "Nginx 未找到！"
        Write-Info "请下载: http://nginx.org/en/download.html"
        Write-Info "解压到: $($Config.NginxDir)"
        $allOk = $false
    }

    # 检查端口占用
    if (Test-PortInUse $Config.FrontPort) {
        Write-Warn "端口 $($Config.FrontPort) 已被占用（可能是之前的 Nginx）"
    }
    if (Test-PortInUse $Config.BackPort) {
        Write-Warn "端口 $($Config.BackPort) 已被占用（可能是之前的后端服务）"
    }

    if (-not $allOk) {
        Write-Error "环境检查未通过，请安装缺少的组件后重新运行"
        exit 1
    }

    Write-Success "环境检查通过"
}

# ───────────────────────────────────────────────
# 步骤 2: 拉取/更新代码
# ───────────────────────────────────────────────
function Step-PullCode {
    Write-Step 2 7 "拉取/更新代码"

    if (Test-Path "$($Config.ProjectDir)\.git") {
        Write-Info "检测到已有代码，执行 git pull 更新..."
        Set-Location $Config.ProjectDir
        git pull
        if ($LASTEXITCODE -ne 0) {
            Write-Error "git pull 失败"
            exit 1
        }
    } else {
        Write-Info "首次部署，执行 git clone..."
        $parentDir = Split-Path $Config.ProjectDir -Parent
        if (-not (Test-Path $parentDir)) {
            New-Item -ItemType Directory -Path $parentDir -Force | Out-Null
        }
        Set-Location $parentDir
        git clone $Config.GitRepoUrl $Config.ProjectDir
        if ($LASTEXITCODE -ne 0) {
            Write-Error "git clone 失败"
            exit 1
        }
    }

    Write-Success "代码更新完成"
}

# ───────────────────────────────────────────────
# 步骤 3: 安装后端依赖
# ───────────────────────────────────────────────
function Step-InstallBackend {
    Write-Step 3 7 "安装后端依赖"

    $backendDir = Join-Path $Config.ProjectDir "inventory-agent-server"
    Set-Location $backendDir

    Write-Info "正在安装后端依赖（可能需要几分钟）..."
    npm install
    if ($LASTEXITCODE -ne 0) {
        Write-Error "后端依赖安装失败"
        exit 1
    }

    # 检查 .env 文件
    $envFile = Join-Path $backendDir ".env"
    if (-not (Test-Path $envFile)) {
        Write-Warn "后端 .env 文件不存在"
        $exampleEnv = Join-Path $backendDir ".env.example"
        if (Test-Path $exampleEnv) {
            Write-Info "已从 .env.example 复制，请检查配置是否正确"
            Copy-Item $exampleEnv $envFile
        } else {
            Write-Error "找不到 .env 或 .env.example 文件"
            exit 1
        }
    } else {
        Write-Success "后端 .env 文件已存在"
    }

    Write-Success "后端依赖安装完成"
}

# ───────────────────────────────────────────────
# 步骤 4: 构建前端
# ───────────────────────────────────────────────
function Step-BuildFrontend {
    Write-Step 4 7 "构建前端"

    $frontendDir = Join-Path $Config.ProjectDir "inventory-agent"
    Set-Location $frontendDir

    Write-Info "正在安装前端依赖（可能需要几分钟）..."
    npm install
    if ($LASTEXITCODE -ne 0) {
        Write-Error "前端依赖安装失败"
        exit 1
    }

    Write-Info "正在构建生产版本..."
    npm run build
    if ($LASTEXITCODE -ne 0) {
        Write-Error "前端构建失败"
        exit 1
    }

    $distDir = Join-Path $frontendDir "dist"
    if (-not (Test-Path $distDir)) {
        Write-Error "构建后未找到 dist 目录"
        exit 1
    }

    Write-Success "前端构建完成: $distDir"
}

# ───────────────────────────────────────────────
# 步骤 5: 配置 Nginx
# ───────────────────────────────────────────────
function Step-ConfigureNginx {
    Write-Step 5 7 "配置 Nginx"

    $nginxConf = Join-Path $Config.NginxDir "conf\nginx.conf"
    $frontendDist = Join-Path $Config.ProjectDir "inventory-agent\dist"

    # 备份原配置
    $backupConf = "$nginxConf.backup.$(Get-Date -Format 'yyyyMMddHHmmss')"
    if (Test-Path $nginxConf) {
        Copy-Item $nginxConf $backupConf -Force
        Write-Info "已备份原配置: $backupConf"
    }

    # 生成新配置
    $nginxConfigContent = @"
worker_processes  1;

events {
    worker_connections  1024;
}

http {
    include       mime.types;
    default_type  application/octet-stream;
    sendfile        on;
    keepalive_timeout  65;
    client_max_body_size 50M;

    # 前端 + 后端反向代理
    server {
        listen       $($Config.FrontPort);
        server_name  localhost;

        # 前端静态文件
        location / {
            root   $frontendDist.Replace('\', '/');
            index  index.html;
            try_files `$uri `$uri/ /index.html;
        }

        # 后端 API 反向代理
        location /api/ {
            proxy_pass http://localhost:$($Config.BackPort)/;
            proxy_set_header Host `$host;
            proxy_set_header X-Real-IP `$remote_addr;
            proxy_set_header X-Forwarded-For `$proxy_add_x_forwarded_for;
            proxy_connect_timeout 30s;
            proxy_send_timeout 30s;
            proxy_read_timeout 30s;
        }

        # ASR 语音识别
        location /asr/ {
            proxy_pass http://localhost:$($Config.BackPort)/asr/;
            proxy_set_header Host `$host;
            proxy_read_timeout 60s;
        }

        # OCR 文字识别
        location /ocr/ {
            proxy_pass http://localhost:$($Config.BackPort)/ocr/;
            proxy_set_header Host `$host;
        }

        # ERP 接口
        location /erp/ {
            proxy_pass http://localhost:$($Config.BackPort)/erp/;
            proxy_set_header Host `$host;
        }

        error_page   500 502 503 504  /50x.html;
        location = /50x.html {
            root   html;
        }
    }
}
"@

    $nginxConfigContent | Out-File -FilePath $nginxConf -Encoding UTF8 -Force
    Write-Success "Nginx 配置已更新"

    # 测试 Nginx 配置
    Set-Location $Config.NginxDir
    $testResult = .\nginx.exe -t 2>&1
    if ($LASTEXITCODE -eq 0) {
        Write-Success "Nginx 配置测试通过"
    } else {
        Write-Error "Nginx 配置测试失败: $testResult"
        exit 1
    }
}

# ───────────────────────────────────────────────
# 步骤 6: 启动后端服务
# ───────────────────────────────────────────────
function Step-StartBackend {
    Write-Step 6 7 "启动后端服务"

    $backendDir = Join-Path $Config.ProjectDir "inventory-agent-server"
    Set-Location $backendDir

    # 检查是否已有进程在运行
    $existingProcess = pm2 list | Select-String $Config.Pm2Name
    if ($existingProcess) {
        Write-Info "检测到已有进程，执行重启..."
        pm2 restart $Config.Pm2Name
    } else {
        Write-Info "启动后端服务..."
        pm2 start src/index.ts --name $Config.Pm2Name --interpreter tsx
    }

    if ($LASTEXITCODE -ne 0) {
        Write-Error "后端服务启动失败"
        exit 1
    }

    # 保存 PM2 配置（开机自启）
    pm2 save

    Write-Success "后端服务已启动"
    Write-Info "PM2 进程列表:"
    pm2 list
}

# ───────────────────────────────────────────────
# 步骤 7: 启动 Nginx
# ───────────────────────────────────────────────
function Step-StartNginx {
    Write-Step 7 7 "启动 Nginx"

    Set-Location $Config.NginxDir

    # 检查 Nginx 是否已在运行
    $nginxProcess = Get-Process nginx -ErrorAction SilentlyContinue
    if ($nginxProcess) {
        Write-Info "Nginx 正在运行，执行 reload..."
        .\nginx.exe -s reload
    } else {
        Write-Info "启动 Nginx..."
        Start-Process .\nginx.exe -WorkingDirectory $Config.NginxDir
        Start-Sleep -Seconds 2
    }

    # 验证 Nginx 是否启动
    $nginxProcess = Get-Process nginx -ErrorAction SilentlyContinue
    if ($nginxProcess) {
        Write-Success "Nginx 已启动"
    } else {
        Write-Error "Nginx 启动失败"
        exit 1
    }
}

# ───────────────────────────────────────────────
# 最终状态检查
# ───────────────────────────────────────────────
function Step-HealthCheck {
    Write-Host ""
    Write-Host "========================================" -ForegroundColor Green
    Write-Host "         部署完成！状态检查              " -ForegroundColor Green
    Write-Host "========================================" -ForegroundColor Green

    # 检查后端端口
    $backOk = Test-PortInUse $Config.BackPort
    if ($backOk) {
        Write-Success "后端服务运行正常 (端口 $($Config.BackPort))"
    } else {
        Write-Error "后端服务未启动 (端口 $($Config.BackPort))"
    }

    # 检查前端端口
    $frontOk = Test-PortInUse $Config.FrontPort
    if ($frontOk) {
        Write-Success "Nginx 运行正常 (端口 $($Config.FrontPort))"
    } else {
        Write-Error "Nginx 未启动 (端口 $($Config.FrontPort))"
    }

    # 获取公网 IP
    try {
        $publicIP = (Invoke-WebRequest -Uri "http://ifconfig.me" -TimeoutSec 5).Content.Trim()
        Write-Host ""
        Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
        Write-Host "  访问地址: http://$publicIP" -ForegroundColor Cyan
        Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
    } catch {
        Write-Warn "无法获取公网 IP，请手动查看服务器公网地址"
    }

    Write-Host ""
    Write-Info "常用命令:"
    Write-Host "  查看后端日志: pm2 logs $($Config.Pm2Name)"
    Write-Host "  重启后端:     pm2 restart $($Config.Pm2Name)"
    Write-Host "  停止后端:     pm2 stop $($Config.Pm2Name)"
    Write-Host "  重启 Nginx:   cd $($Config.NginxDir); .\nginx.exe -s reload"
    Write-Host "  停止 Nginx:   cd $($Config.NginxDir); .\nginx.exe -s stop"
}

# ═══════════════════════════════════════════════
# 主程序入口
# ═══════════════════════════════════════════════
function Main {
    Clear-Host
    Write-Host ""
    Write-Host "╔══════════════════════════════════════════════════════╗" -ForegroundColor Cyan
    Write-Host "║     ERP 库存助手 - Windows Server 一键部署脚本       ║" -ForegroundColor Cyan
    Write-Host "╚══════════════════════════════════════════════════════╝" -ForegroundColor Cyan
    Write-Host ""

    # 请求管理员权限
    if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        Write-Warn "建议以管理员身份运行此脚本，以确保能正确操作服务"
        Write-Info "右键 PowerShell → 以管理员身份运行，然后执行此脚本"
        $continue = Read-Host "是否继续? (y/n)"
        if ($continue -ne 'y') {
            exit 0
        }
    }

    # 记录开始时间
    $startTime = Get-Date

    # 执行各步骤
    Step-CheckEnvironment
    Step-PullCode
    Step-InstallBackend
    Step-BuildFrontend
    Step-ConfigureNginx
    Step-StartBackend
    Step-StartNginx
    Step-HealthCheck

    # 计算耗时
    $duration = (Get-Date) - $startTime
    Write-Host ""
    Write-Host "========================================" -ForegroundColor Green
    Write-Host " 部署完成！总耗时: $($duration.Minutes)分 $($duration.Seconds)秒" -ForegroundColor Green
    Write-Host "========================================" -ForegroundColor Green

    # 保持窗口打开
    Write-Host ""
    Read-Host "按 Enter 键退出"
}

# 运行主程序
Main
