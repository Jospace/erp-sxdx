# ERP 库存助手部署说明

## 推荐方式

本项目可以用“前端静态文件 + Node 后端 + Nginx 反向代理”的方式部署。

服务器目标目录建议使用：

```bash
/opt/erp
```

公网只开放 80 端口。后端只监听本机 3001，由 Nginx 转发 `/api/` 请求。

## 本地打包

在本地项目目录执行：

```bash
cd inventory-agent
npm run build

cd ../inventory-agent-server
npm run build
```

需要上传到服务器的内容：

```text
inventory-agent/dist
inventory-agent-server/dist
inventory-agent-server/package.json
inventory-agent-server/package-lock.json
inventory-agent-server/.env.example
deploy/nginx-erp-linux.conf
```

## 服务器部署

上传后，服务器目录形如：

```text
/opt/erp/inventory-agent/dist
/opt/erp/inventory-agent-server/dist
/opt/erp/inventory-agent-server/package.json
/opt/erp/inventory-agent-server/package-lock.json
```

在服务器执行：

```bash
cd /opt/erp/inventory-agent-server
npm ci --omit=dev
cp .env.example .env
```

然后编辑 `.env`，填入真实的阿里云语音识别配置。

启动后端：

```bash
npm install -g pm2
pm2 start dist/index.js --name erp-server
pm2 save
```

配置 Nginx：

```bash
sudo cp /opt/erp/deploy/nginx-erp-linux.conf /etc/nginx/conf.d/erp.conf
sudo nginx -t
sudo systemctl reload nginx
```

## 验证

在服务器执行：

```bash
curl http://127.0.0.1:3001/health
curl http://127.0.0.1/health
```

都返回 `status: ok` 后，再访问：

```text
http://服务器公网IP
```

## 常用命令

```bash
pm2 list
pm2 logs erp-server
pm2 restart erp-server
sudo nginx -t
sudo systemctl reload nginx
```
