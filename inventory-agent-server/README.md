# 库存助手 - 阿里云 ASR 语音识别后端

## 快速启动

### 1. 安装依赖

```bash
cd inventory-agent-server
npm install
```

### 2. 配置环境变量

复制 `.env.example` 为 `.env` 并配置：

```bash
cp .env.example .env
```

编辑 `.env` 文件：

```bash
# 阿里云配置（真实模式）
ALIYUN_ACCESS_KEY_ID=your_access_key_id
ALIYUN_ACCESS_KEY_SECRET=your_access_key_secret
ALIYUN_NLS_APPKEY=your_nls_appkey

# Mock 模式（本地开发调试）
ALIYUN_ASR_MOCK=true

# 服务器配置
PORT=3001
```

### 3. 启动后端服务

```bash
npm run dev
```

后端服务启动在 http://localhost:3001

### 4. 启动前端

```bash
cd inventory-agent
npm run dev
```

前端启动在 http://localhost:5174

## 环境变量说明

| 变量 | 说明 | 示例 |
|------|------|------|
| `ALIYUN_ACCESS_KEY_ID` | 阿里云 AccessKey ID | LTAI5t... |
| `ALIYUN_ACCESS_KEY_SECRET` | 阿里云 AccessKey Secret |  |
| `ALIYUN_NLS_APPKEY` | 智能语音项目 Appkey |  |
| `ALIYUN_ASR_MOCK` | 是否启用 Mock | `true` 或 `false` |
| `PORT` | 服务端口 | 3001 |

## API 接口

### 语音转写

```
POST /api/asr/transcribe
Content-Type: multipart/form-data

参数:
- audio: 音频文件 (wav, webm, mp3)
- format: 音频格式 (可选)

响应:
{
  "success": true,
  "text": "入库5瓶农夫山泉",
  "message": ""
}
```

## Mock 模式

设置 `ALIYUN_ASR_MOCK=true` 时，不调用真实阿里云服务，直接返回模拟结果：

```json
{
  "success": true,
  "text": "入库5瓶农夫山泉",
  "message": "mock asr"
}
```

## 阿里云配置获取

1. 登录阿里云控制台
2. 开通「智能语音交互」服务
3. 创建语音识别项目，获取 Appkey
4. 获取 AccessKey（建议使用 RAM 用户）
5. 确保 AccessKey 有语音服务权限
