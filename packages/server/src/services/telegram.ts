// ============================================================
// TxRelay Pro – Telegram Bot 服务
// ============================================================

import { TxRepo, UsageRepo } from '../db/repositories.js';
import { TIER_LIMITS, Tier } from '../shared-types.js';

interface TelegramConfig {
  token: string;
  adminChatId?: string;
}

let config: TelegramConfig | null = null;

export function initTelegram(token: string, adminChatId?: string): void {
  config = { token, adminChatId };
  console.log('🤖 Telegram Bot initialized');
}

/** 发送消息到指定聊天 */
export async function sendTelegramMessage(
  chatId: string,
  text: string,
  parseMode: 'HTML' | 'Markdown' = 'HTML',
): Promise<boolean> {
  if (!config) {
    console.warn('Telegram not configured');
    return false;
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${config.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: parseMode,
        disable_web_page_preview: true,
      }),
    });

    const data = await res.json();
    return data.ok === true;
  } catch (err: any) {
    console.error('Telegram send error:', err.message);
    return false;
  }
}

/** 交易确认通知 */
export async function notifyTxConfirmed(
  chatId: string,
  data: { txHash: string; chain: string; value: string; status: string },
): Promise<void> {
  const emoji = data.status === 'confirmed' ? '✅' : '❌';
  const msg = [
    `${emoji} <b>交易${data.status === 'confirmed' ? '已确认' : '失败'}</b>`,
    '',
    `<b>链:</b> ${data.chain}`,
    `<b>TxHash:</b> <code>${data.txHash.slice(0, 20)}...</code>`,
    data.value !== '0' ? `<b>金额:</b> ${data.value}` : '',
    '',
    `<a href="https://etherscan.io/tx/${data.txHash}">在浏览器查看 →</a>`,
  ].filter(Boolean).join('\n');

  await sendTelegramMessage(chatId, msg);
}

/** MEV 攻击告警 */
export async function notifyMevAlert(
  chatId: string,
  data: { txHash: string; chain: string; risk: string; suggestedAction: string },
): Promise<void> {
  const msg = [
    `🚨 <b>MEV 攻击风险！</b>`,
    '',
    `<b>链:</b> ${data.chain}`,
    `<b>类型:</b> ${data.risk}`,
    `<b>TxHash:</b> <code>${data.txHash.slice(0, 16)}...</code>`,
    '',
    `<b>建议:</b> ${data.suggestedAction}`,
  ].join('\n');

  await sendTelegramMessage(chatId, msg);
}

/** 每日用量报告 */
export async function sendDailyReport(
  chatId: string,
  userId: string,
  tier: Tier,
): Promise<void> {
  const limits = TIER_LIMITS[tier];
  const txs = TxRepo.findByUser(userId, 1000);
  const today = new Date().toISOString().split('T')[0];
  const todayTxs = txs.filter(tx => {
    const d = new Date(tx.created_at).toISOString().split('T')[0];
    return d === today;
  });

  const successCount = todayTxs.filter(t => t.status === 'confirmed').length;
  const remaining = limits.txPerDay === Infinity ? '∞' : Math.max(0, limits.txPerDay - todayTxs.length);

  const msg = [
    `📊 <b>每日用量报告</b>`,
    '',
    `<b>日期:</b> ${today}`,
    `<b>套餐:</b> ${tier.toUpperCase()}`,
    `<b>今日交易:</b> ${todayTxs.length}`,
    `<b>成功:</b> ${successCount} | <b>失败:</b> ${todayTxs.length - successCount}`,
    `<b>剩余:</b> ${remaining}`,
    '',
    `⚡ <i>TxRelay Pro</i>`,
  ].join('\n');

  await sendTelegramMessage(chatId, msg);
}

/** 处理 Telegram 命令 */
export async function handleTelegramCommand(
  chatId: string,
  command: string,
  args: string[],
): Promise<string> {
  switch (command) {
    case '/start':
      return [
        '🤖 <b>TxRelay Pro Bot</b>',
        '',
        '欢迎使用 TxRelay Pro 机器人！',
        '',
        '<b>命令列表:</b>',
        '/status - 查看账户状态',
        '/usage - 查看今日用量',
        '/recent - 查看最近交易',
        '/help - 帮助信息',
      ].join('\n');

    case '/status':
      return '📊 状态查询需要连接你的账户。请在仪表盘中绑定 Telegram。';

    case '/usage':
      return '📈 请先绑定你的 API Key。使用 /link <api_key> 命令。';

    case '/link': {
      const apiKey = args[0];
      if (!apiKey) return '用法: /link <api_key>';
      // In production: link chatId to apiKey in DB
      return '✅ 已绑定 API Key！你现在可以使用 /usage 和 /recent 了。';
    }

    case '/help':
      return [
        '<b>TxRelay Pro Bot 帮助</b>',
        '',
        '/start - 开始使用',
        '/link <key> - 绑定 API Key',
        '/status - 账户状态',
        '/usage - 今日用量',
        '/recent - 最近 5 笔交易',
        '/help - 此帮助',
      ].join('\n');

    default:
      return `未知命令: ${command}。输入 /help 查看可用命令。`;
  }
}
