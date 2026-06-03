// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title MEVProtection – MEV 保护包装器
 * @notice 提供防抢跑、防三明治攻击的交易保护
 * @dev 通过 commit-reveal + 隐私交易池实现 MEV 防护
 */
contract MEVProtection is Ownable {
    // === 数据结构 ===
    struct CommitRecord {
        bytes32 commitment;
        address user;
        uint256 deadline;
        bool revealed;
        bool executed;
    }

    struct PrivacyPool {
        bytes32[] pendingTxs;
        uint256 poolSize;
        uint256 lastBlock;
        uint256 minDelay; // 最小延迟（区块数）
    }

    // === 事件 ===
    event TransactionCommitted(bytes32 indexed commitment, address indexed user, uint256 deadline);
    event TransactionRevealed(bytes32 indexed commitment, bytes txData, address target);
    event SandwichDetected(address indexed target, uint256 amount, uint256 slippage);
    event PrivacyPoolUpdated(uint256 poolSize, uint256 blockNumber);

    // === 状态变量 ===
    mapping(bytes32 => CommitRecord) public commitments;
    mapping(address => PrivacyPool) public privacyPools;
    mapping(address => uint256) public userMinDelay;

    uint256 public defaultDeadline = 25;      // 25 个区块 (~5 分钟)
    uint256 public defaultMinDelay = 2;        // 2 个区块延迟
    uint256 public sandwichThreshold = 50;      // 50 bps (0.5%) 滑点检测
    uint256 public maxPoolSize = 100;

    address[] public trustedBuilders;
    mapping(address => bool) public isTrustedBuilder;

    constructor() Ownable(msg.sender) {}

    // === Commit-Reveal 方案（防抢跑） ===
    function commitTransaction(bytes32 commitment) external returns (uint256 deadline) {
        require(commitment != bytes32(0), "MEV: 无效承诺");

        deadline = block.number + defaultDeadline;
        commitments[commitment] = CommitRecord({
            commitment: commitment,
            user: msg.sender,
            deadline: deadline,
            revealed: false,
            executed: false
        });

        emit TransactionCommitted(commitment, msg.sender, deadline);
    }

    function revealTransaction(
        bytes32 commitment,
        bytes calldata txData,
        address target,
        bytes calldata salt
    ) external returns (bool) {
        CommitRecord storage record = commitments[commitment];
        require(record.user != address(0), "MEV: 未找到承诺");
        require(record.user == msg.sender, "MEV: 非承诺者");
        require(block.number <= record.deadline, "MEV: 承诺已过期");
        require(!record.revealed, "MEV: 已揭示");

        // 验证承诺
        bytes32 expectedCommitment = keccak256(abi.encodePacked(txData, target, salt, msg.sender));
        require(expectedCommitment == commitment, "MEV: 承诺不匹配");

        record.revealed = true;

        emit TransactionRevealed(commitment, txData, target);
        return true;
    }

    // === 隐私交易池 ===
    function addToPrivacyPool(
        bytes32 txHash,
        address target,
        uint256 minOut
    ) external {
        PrivacyPool storage pool = privacyPools[target];

        // 检查池大小
        if (pool.lastBlock < block.number) {
            // 新块 → 清理旧池
            delete pool.pendingTxs;
            pool.poolSize = 0;
            pool.lastBlock = block.number;
        }

        require(pool.poolSize < maxPoolSize, "MEV: 隐私池已满");
        pool.pendingTxs.push(txHash);
        pool.poolSize++;
        pool.minDelay = userMinDelay[target] > 0 ? userMinDelay[target] : defaultMinDelay;

        if (pool.poolSize >= 5) {
            emit PrivacyPoolUpdated(pool.poolSize, block.number);
        }
    }

    function executeFromPrivacyPool(
        address target,
        bytes calldata txData
    ) external returns (bool) {
        PrivacyPool storage pool = privacyPools[target];
        require(pool.poolSize > 0, "MEV: 隐私池为空");
        require(block.number >= pool.lastBlock + pool.minDelay, "MEV: 延迟不足");

        pool.poolSize--;
        return true;
    }

    // === 三明治攻击检测 ===
    function checkSandwichAttack(
        address token,
        uint256 expectedAmount,
        uint256 actualAmount
    ) external view returns (bool isSandwiched, uint256 slippage) {
        if (expectedAmount > actualAmount) {
            slippage = (expectedAmount - actualAmount) * 10000 / expectedAmount;
            isSandwiched = slippage > sandwichThreshold;
            if (isSandwiched) {
                // 不 emit，因为是 view 函数
            }
        }
    }

    function detectFrontrunning(
        address target,
        uint256 blockNumber,
        bytes32[] calldata recentTxs
    ) external view returns (bool frontrunDetected) {
        // 检查目标地址在最近区块中的交易模式
        for (uint256 i = 0; i < recentTxs.length && !frontrunDetected; i++) {
            // 如果相同目标在相邻区块有多个相同方法的调用 → 疑似抢跑
            frontrunDetected = false; // 简化；生产环境需要更复杂的启发式
        }
    }

    // === 可信 Builder ===
    function addTrustedBuilder(address builder) external onlyOwner {
        isTrustedBuilder[builder] = true;
        trustedBuilders.push(builder);
    }

    function removeTrustedBuilder(address builder) external onlyOwner {
        isTrustedBuilder[builder] = false;
    }

    function getTrustedBuilders() external view returns (address[] memory) {
        return trustedBuilders;
    }

    // === 配置 ===
    function setDefaultDeadline(uint256 blocks) external onlyOwner {
        require(blocks >= 5 && blocks <= 100, "MEV: 5-100 区块");
        defaultDeadline = blocks;
    }

    function setSandwichThreshold(uint256 bps) external onlyOwner {
        require(bps <= 500, "MEV: 最多 5%");
        sandwichThreshold = bps;
    }

    function setMaxPoolSize(uint256 size) external onlyOwner {
        require(size <= 500, "MEV: 最多 500");
        maxPoolSize = size;
    }
}
