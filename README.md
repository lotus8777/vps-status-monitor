# VPS Pulse · Orbital Fleet Telemetry

一个独立自托管、零第三方服务端依赖的 VPS 实时探针与服务器状态监控系统，采用 **Orbital Telemetry（深空精密遥测控制台）** 原创视觉风格。

## 核心特性

- **零第三方依赖后端与探针**：服务端与 Linux 探针均仅使用 Python 3 标准库（兼容 Python 3.8 – 3.14），无需 `pip install`，单进程低内存占用，SQLite WAL 模式持久化历史数据。
- **2 秒级实时推送（SSE）**：Server-Sent Events 毫秒级同步集群算力、内存、磁盘、网络速率与连接数，同时在内存中维护 10 分钟高频环形缓冲用于顺滑实时曲线。
- **IP 归属地自动识别**：探针启动及每 6 小时自动获取公网 IP、国家/地区、城市、ISP 与经纬度，自动生成节点名称、地域分组并在矢量世界坐标地图上打点定位。
- **四线网络延迟拨测**：内置并发 TCP RTT 探测（默认 `CT` 电信、`CU` 联通、`CM` 移动、`CF` Cloudflare），支持首页色块条（绿/琥珀/红 + 丢包率）与详情页多周期折线图、毛刺平滑（Despike）与双滑块时间窗缩放。
- **Orbital Telemetry 前端**：
  - 深色深空曜石玻璃质感（默认）与浅色精密仪表模式一键切换，支持中/英双语。
  - 总览区聚合在线率、全集群实时上下行速率与 10 分钟双面积波形图、累计流量、峰值节点切换（CPU / 内存 / 网络）及交互式 SVG 世界坐标地图。
  - 卡片视图 / 紧凑表格视图切换、地区与分组筛选、`/` 快捷键搜索、多维度排序。
  - 节点详情页支持 `10m / 30m / 1h / 6h / 12h / 24h` 多周期资源图表（CPU、内存/Swap、网络、磁盘 I/O、TCP/UDP/进程数）与可用率色块条。
  - 管理后台支持节点重命名、分组、排序、到期时间与价格标注、自定义站点标题与探测目标，以及一键生成探针安装命令。
- **子路径友好**：前端构建启用 `base: './'` + Hash 路由 + 相对 API 路径，无需重新编译即可部署在 `/` 或 `/status/` 等任意 Nginx 子路径下。

## 目录结构

```text
vps-status-monitor/
├── server/                 # 纯 Python 3 标准库后端 (HTTP API + SSE + SQLite)
│   ├── __init__.py
│   ├── config.py
│   ├── db.py
│   └── app.py
├── agent/                  # 零依赖 Linux /proc 探针与一键安装脚本
│   ├── agent.py
│   └── install.sh
├── frontend/               # React + Vite + Tailwind CSS v4 前端
├── scripts/                # 服务端 systemd 部署脚本
│   └── deploy-server.sh
├── Dockerfile
├── docker-compose.yml
├── LICENSE
└── README.md
```

## 快速部署

### 方式一：Docker Compose

```bash
git clone https://github.com/lotus8777/vps-status-monitor.git
cd vps-status-monitor
# 修改 docker-compose.yml 中的 AGENT_TOKEN 和 ADMIN_PASSWORD
docker compose up -d --build
```

默认监听 `http://0.0.0.0:3080`。

### 方式二：Systemd 原生部署（Ubuntu / Debian）

```bash
# 1. 构建前端
cd frontend && npm install && npm run build && cd ..

# 2. 部署服务端（详见 scripts/deploy-server.sh）
sudo bash scripts/deploy-server.sh
```

### 部署 Linux 探针（被监控 VPS）

在任意一台具有 Python 3 的 Linux VPS 上执行面板后台生成的安装命令，或手动运行：

```bash
curl -fsSL https://你的面板地址/install-agent.sh | sudo bash -s -- \
  --server https://你的面板地址 \
  --token 你的AGENT_TOKEN \
  --id 节点唯一ID \
  --alias 节点别名
```

## 环境变量说明

| 变量 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `HOST` | `127.0.0.1` | 服务端监听地址 |
| `PORT` | `3080` | 服务端监听端口 |
| `DATA_DIR` | `./data` | SQLite 数据库目录 |
| `STATIC_DIR` | `../frontend/dist` | 前端静态产物目录 |
| `AGENT_TOKEN` | 随机生成提示 | 探针上报鉴权密钥 |
| `ADMIN_PASSWORD` | 随机生成提示 | 管理后台登录密码 |
| `SITE_TITLE` | `VPS Pulse` | 站点标题 |
| `SITE_SUBTITLE` | `Orbital Fleet Telemetry` | 站点副标题 |
