import { Router, type Request, type Response } from 'express';
import { handleTelegramCommand, sendTelegramMessage } from '../services/telegram.js';

export const telegramRouter = Router();

/** Telegram Bot Webhook */
telegramRouter.post('/webhook', async (req: Request, res: Response) => {
  try {
    const { message } = req.body;

    if (message?.text) {
      const chatId = message.chat.id.toString();
      const text = message.text as string;

      if (text.startsWith('/')) {
        const parts = text.split(' ');
        const command = parts[0].toLowerCase();
        const args = parts.slice(1);
        const reply = await handleTelegramCommand(chatId, command, args);
        await sendTelegramMessage(chatId, reply);
      } else {
        await sendTelegramMessage(chatId, '请使用命令，输入 /help 查看可用命令。');
      }
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('Telegram webhook error:', err);
    res.status(500).json({ ok: false });
  }
});
