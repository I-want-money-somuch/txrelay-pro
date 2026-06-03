#!/usr/bin/env node
// ============================================================
// TxRelay Pro – CLI 工具
// ============================================================

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import 'dotenv/config';

const API_URL = process.env.TXRELAY_API_URL || 'http://localhost:3000/api/v1';

const program = new Command();

// === 主程序 ===
program
  .name('txrelay')
  .description('🚀 TxRelay Pro CLI – 高级交易中继工具')
  .version('1.0.0');

// === relay 命令 ===
const relayCmd = program
  .command('relay')
  .description('提交一笔交易到中继网络');

relayCmd
  .command('send')
  .description('发送单笔交易')
  .requiredOption('-c, --chain <chain>', '链名称 (ethereum, polygon, arbitrum, etc.)')
  .requiredOption('-t, --to <address>', '目标合约地址')
  .requiredOption('-d, --data <hex>', '交易数据 (calldata)')
  .option('-v, --value <ether>', '发送的 ETH 数量', '0')
  .option('-g, --gas-limit <limit>', 'Gas 上限')
  .option('--fast', '优先加速模式')
  .option('--mev-protect', '启用 MEV 保护')
  .option('--flashbots', '使用 Flashbots 中继')
  .action(async (options) => {
    const spinner = ora('提交交易中...').start();

    try {
      const apiKey = process.env.TXRELAY_API_KEY;
      if (!apiKey) {
        spinner.fail('请设置 TXRELAY_API_KEY 环境变量');
        process.exit(1);
      }

      const body = {
        chain: options.chain,
        to: options.to,
        data: options.data,
        value: options.value,
        gasLimit: options.gasLimit,
        hints: {
          fastMode: options.fast,
          mevProtect: options.mevProtect,
          flashbots: options.flashbots,
        },
      };

      const res = await fetch(`${API_URL}/relay`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
      });

      const result = await res.json();

      if (result.success) {
        spinner.succeed(chalk.green('交易已提交！'));
        console.log(chalk.cyan('\n📋 交易详情:'));
        console.log(`  TxHash:     ${chalk.yellow(result.txHash)}`);
        console.log(`  中继方式:   ${result.relayedVia}`);
        console.log(`  Gas 估算:   ${result.gasEstimate}`);
        console.log(`  预计入块:   ${result.estimatedInclusion}s`);
        if (result.fee) console.log(`  中继费用:   ${result.fee}`);
      } else if (result.mevWarning) {
        spinner.warn(chalk.yellow('⚠️  MEV 风险检测！'));
        result.risks.forEach((r: string) => console.log(`  - ${chalk.yellow(r)}`));
      } else {
        spinner.fail(chalk.red(`失败: ${result.error}`));
      }
    } catch (err: any) {
      spinner.fail(chalk.red(`网络错误: ${err.message}`));
    }
  });

relayCmd
  .command('bundle')
  .description('发送交易捆绑（需要 PRO+ 套餐）')
  .requiredOption('-c, --chain <chain>', '链名称')
  .requiredOption('-f, --file <path>', '包含交易列表的 JSON 文件')
  .option('--mev-protect', '启用 MEV 保护')
  .action(async (options) => {
    const spinner = ora('提交捆绑交易中...').start();

    try {
      const apiKey = process.env.TXRELAY_API_KEY;
      if (!apiKey) {
        spinner.fail('请设置 TXRELAY_API_KEY 环境变量');
        process.exit(1);
      }

      const fs = await import('fs');
      const txs = JSON.parse(fs.readFileSync(options.file, 'utf-8'));

      const body = {
        chain: options.chain,
        transactions: txs,
      };

      const res = await fetch(`${API_URL}/relay/bundle`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
      });

      const result = await res.json();

      if (result.success) {
        spinner.succeed(chalk.green('捆绑交易已提交！'));
        console.log(`  BundleHash: ${chalk.yellow(result.bundleHash)}`);
        console.log(`  交易数:     ${txs.length}`);
      } else {
        spinner.fail(chalk.red(`失败: ${result.error}`));
      }
    } catch (err: any) {
      spinner.fail(chalk.red(`错误: ${err.message}`));
    }
  });

relayCmd
  .command('simulate')
  .description('模拟交易（Gas 估算 + MEV 检测）')
  .requiredOption('-c, --chain <chain>', '链名称')
  .requiredOption('-t, --to <address>', '目标合约地址')
  .requiredOption('-d, --data <hex>', '交易数据')
  .option('-v, --value <ether>', 'ETH 数量', '0')
  .action(async (options) => {
    const spinner = ora('模拟交易中...').start();

    try {
      const apiKey = process.env.TXRELAY_API_KEY;
      if (!apiKey) {
        spinner.fail('请设置 TXRELAY_API_KEY 环境变量');
        process.exit(1);
      }

      const res = await fetch(`${API_URL}/relay/simulate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          chain: options.chain,
          to: options.to,
          data: options.data,
          value: options.value,
        }),
      });

      const result = await res.json();
      spinner.succeed('模拟完成');

      console.log(chalk.cyan('\n📊 Gas 估算:'));
      console.log(`  Gas Limit:        ${result.gasEstimate}`);
      console.log(`  Max Fee:          ${result.gasPrice.maxFeePerGas}`);
      console.log(`  Priority Fee:     ${result.gasPrice.maxPriorityFeePerGas}`);

      console.log(chalk.cyan('\n🛡️  MEV 分析:'));
      console.log(`  安全性:           ${result.mev.safe ? chalk.green('✅ 安全') : chalk.red('⚠️ 有风险')}`);
      if (result.mev.risks.length) {
        result.mev.risks.forEach((r: string) => console.log(`  - ${chalk.yellow(r)}`));
      }
    } catch (err: any) {
      spinner.fail(chalk.red(`错误: ${err.message}`));
    }
  });

relayCmd
  .command('status')
  .description('查询交易状态')
  .requiredOption('-h, --hash <txHash>', '交易哈希')
  .action(async (options) => {
    const spinner = ora('查询中...').start();

    try {
      const apiKey = process.env.TXRELAY_API_KEY || 'demo';
      const res = await fetch(`${API_URL}/relay/status/${options.hash}`, {
        headers: { 'Authorization': `Bearer ${apiKey}` },
      });
      const result = await res.json();
      spinner.succeed('查询完成');

      console.log(`  状态:       ${chalk.green(result.status)}`);
      console.log(`  确认数:     ${result.confirmations}`);
      console.log(`  区块:       ${result.blockNumber}`);
    } catch (err: any) {
      spinner.fail(chalk.red(`错误: ${err.message}`));
    }
  });

// === auth 命令 ===
const authCmd = program.command('auth').description('API Key 管理');

authCmd
  .command('register')
  .description('注册获取 API Key')
  .requiredOption('-u, --user <id>', '用户 ID')
  .requiredOption('-e, --email <email>', '邮箱')
  .option('--tier <tier>', '套餐 (free/pro/enterprise)', 'free')
  .action(async (options) => {
    const spinner = ora('注册中...').start();

    try {
      const res = await fetch(`${API_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: options.user,
          email: options.email,
          tier: options.tier,
        }),
      });

      const result = await res.json();
      spinner.succeed(chalk.green('注册成功！'));

      console.log(chalk.cyan('\n🔑 你的 API Key:'));
      console.log(`  ${chalk.yellow(result.apiKey.key)}`);
      console.log(chalk.red('\n⚠️  请妥善保管，此 Key 仅显示一次！'));
      console.log(chalk.gray('\n设置环境变量:'));
      console.log(chalk.gray(`  export TXRELAY_API_KEY=${result.apiKey.key}`));
      console.log(`\n  套餐:   ${chalk.blue(result.tier)}`);
      console.log(`  每日上限: ${result.limits.txPerDay}`);
    } catch (err: any) {
      spinner.fail(chalk.red(`错误: ${err.message}`));
    }
  });

authCmd
  .command('usage')
  .description('查看使用统计')
  .action(async () => {
    const spinner = ora('查询中...').start();

    try {
      const apiKey = process.env.TXRELAY_API_KEY;
      if (!apiKey) { spinner.fail('请设置 TXRELAY_API_KEY'); process.exit(1); }

      const res = await fetch(`${API_URL}/auth/usage`, {
        headers: { 'Authorization': `Bearer ${apiKey}` },
      });
      const stats = await res.json();
      spinner.succeed('查询完成');

      console.log(chalk.cyan('\n📊 使用统计:'));
      console.log(`  套餐:       ${chalk.blue(stats.tier)}`);
      console.log(`  今日交易:   ${stats.totalTx}`);
      console.log(`  今日剩余:   ${stats.todayRemaining}`);
      console.log(`  成功:       ${stats.successfulTx}`);
      console.log(`  失败:       ${stats.failedTx}`);
    } catch (err: any) {
      spinner.fail(chalk.red(`错误: ${err.message}`));
    }
  });

// === billing 命令 ===
const billingCmd = program.command('billing').description('计费 & 订阅');

billingCmd
  .command('plans')
  .description('查看所有套餐')
  .action(async () => {
    const spinner = ora('获取套餐...').start();
    try {
      const res = await fetch(`${API_URL}/billing/plans`);
      const { plans } = await res.json();
      spinner.succeed('获取完成\n');

      plans.forEach((p: any) => {
        const tag = p.highlighted ? chalk.green(' ★ 推荐') : '';
        console.log(chalk.cyan(`📦 ${p.name}${tag}`));
        console.log(`  价格: $${p.price.monthly}/月 | $${p.price.yearly}/年`);
        p.features.forEach((f: string) => console.log(`  ${chalk.green('✓')} ${f}`));
        console.log();
      });
    } catch (err: any) {
      spinner.fail(chalk.red(`错误: ${err.message}`));
    }
  });

billingCmd
  .command('upgrade')
  .description('升级套餐')
  .requiredOption('--to <tier>', '目标套餐 (pro/enterprise)')
  .action(async (options) => {
    const spinner = ora('处理升级...').start();
    try {
      const apiKey = process.env.TXRELAY_API_KEY;
      if (!apiKey) { spinner.fail('请设置 TXRELAY_API_KEY'); process.exit(1); }

      const res = await fetch(`${API_URL}/billing/upgrade`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ tier: options.to }),
      });

      const result = await res.json();
      spinner.succeed('升级请求已提交');
      console.log(`\n  当前: ${chalk.yellow(result.currentTier)} → 目标: ${chalk.green(result.targetTier)}`);
      console.log(`  价格: $${result.price.monthly}/月`);
      console.log(`  ${chalk.cyan(result.nextStep)}`);
    } catch (err: any) {
      spinner.fail(chalk.red(`错误: ${err.message}`));
    }
  });

// === chains 命令 ===
program
  .command('chains')
  .description('列出支持的链')
  .action(async () => {
    try {
      const apiKey = process.env.TXRELAY_API_KEY || 'demo';
      const res = await fetch(`${API_URL}/relay/chains`, {
        headers: { 'Authorization': `Bearer ${apiKey}` },
      });
      const { chains } = await res.json();

      console.log(chalk.cyan('🔗 支持的链:\n'));
      chains.forEach((c: any) => {
        console.log(`  ${chalk.green(c.id.padEnd(12))} ChainID: ${c.chainId} | ${c.currency}`);
      });
    } catch (err: any) {
      console.log(chalk.red(`错误: ${err.message}`));
    }
  });

// === 解析 ===
program.parse();
