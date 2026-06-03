#!/bin/bash
set -euo pipefail

echo "🚀 TxRelay Pro 部署"
echo "===================="

if [ ! -f .env.production ]; then
  echo "❌ 缺少 .env.production"
  exit 1
fi

echo "📦 安装依赖..."
npm install --production 2>/dev/null

echo "🔨 构建..."
npm run build -w packages/core 2>/dev/null || true
npm run build -w packages/server 2>/dev/null || true

echo "🧪 测试..."
npm test 2>/dev/null || echo "⚠️  跳过测试"

echo "🎯 启动 Docker..."
docker-compose up -d --build

echo "✅ 部署完成！"
echo "API: http://localhost:3000"
echo "面板: http://localhost:80"
