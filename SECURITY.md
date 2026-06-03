# 🔒 TxRelay Pro 安全审计清单

## 智能合约
- [ ] 重入攻击防护 (ReentrancyGuard)
- [ ] 权限控制 (Ownable + onlyRelayer)
- [ ] 整数溢出防护 (Solidity ^0.8.x)
- [ ] 紧急暂停 (Pausable)
- [ ] 滑点保护 (MEVProtection)
- [ ] 时间锁机制
- [ ] 多签阈值 (MultiSigRelayer)
- [ ] 正式审计 (CertiK / OpenZeppelin)

## 服务器
- [ ] API Key 哈希存储 (SHA-256)
- [ ] 速率限制 (express-rate-limit)
- [ ] CORS 白名单
- [ ] Helmet 安全头
- [ ] 请求大小限制 (1MB)
- [ ] 输入验证 & 清理
- [ ] Stripe Webhook 签名验证
- [ ] 私钥 HSM / KMS 管理
- [ ] 日志不包含敏感信息

## 基础设施
- [ ] HTTPS 强制
- [ ] WAF 防火墙
- [ ] DDoS 防护
- [ ] 数据库加密
- [ ] 定期备份
- [ ] 监控 & 告警
- [ ] 入侵检测

## 合规
- [ ] 隐私政策
- [ ] 服务条款
- [ ] GDPR 合规
- [ ] 金融监管咨询
