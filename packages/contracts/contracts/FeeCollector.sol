// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title FeeCollector – 分层收费管理合约
 * @notice 管理用户套餐、费用折扣和收益分配
 */
contract FeeCollector is Ownable, ReentrancyGuard {
    // === 套餐分级 ===
    enum Tier { FREE, PRO, ENTERPRISE }

    struct UserInfo {
        Tier tier;
        uint256 discount;         // 百分比: 0-50
        uint256 stakedAmount;     // 质押金额 → 折扣
        uint256 totalFeesPaid;    // 累计付费
        uint256 joinedAt;
        bool isActive;
    }

    // === 事件 ===
    event FeeCollected(address indexed user, uint256 amount, bytes32 indexed txId, uint256 timestamp);
    event BundleFeeCollected(address indexed user, uint256 amount, uint256 txCount, bytes32 indexed bundleId, uint256 timestamp);
    event TierUpgraded(address indexed user, Tier oldTier, Tier newTier);
    event RevenueDistributed(address indexed recipient, uint256 amount);
    event Staked(address indexed user, uint256 amount, uint256 newDiscount);
    event Unstaked(address indexed user, uint256 amount);

    // === 状态变量 ===
    mapping(address => UserInfo) public users;
    mapping(address => bool) public authorizedCollectors;
    address[] public allUsers;

    uint256 public totalRevenue;
    uint256 public totalStaked;
    uint256 public protocolFeePercent = 20; // 20% 归协议
    uint256 public stakingDiscountRate = 1;  // 每 1 ETH 质押 = 1% 折扣，上限 50%

    address public treasury;
    address[] public revenueRecipients;
    uint256[] public revenueShares; // 基点: 10000 = 100%

    constructor(address _treasury) Ownable(msg.sender) {
        require(_treasury != address(0), "FeeCollector: 无效国库地址");
        treasury = _treasury;
    }

    modifier onlyCollector() {
        require(authorizedCollectors[msg.sender], "FeeCollector: 未授权");
        _;
    }

    // === 用户管理 ===
    function registerUser(address user, Tier tier) external {
        require(!users[user].isActive || users[user].joinedAt == 0, "FeeCollector: 用户已存在");
        users[user] = UserInfo({
            tier: tier,
            discount: 0,
            stakedAmount: 0,
            totalFeesPaid: 0,
            joinedAt: block.timestamp,
            isActive: true
        });
        allUsers.push(user);
    }

    function upgradeTier(address user, Tier newTier) external onlyOwner {
        require(users[user].isActive, "FeeCollector: 用户不存在");
        Tier oldTier = users[user].tier;
        require(uint8(newTier) > uint8(oldTier), "FeeCollector: 只能升级");

        users[user].tier = newTier;
        emit TierUpgraded(user, oldTier, newTier);
    }

    // === 质押折扣 ===
    function stake() external payable {
        UserInfo storage user = users[msg.sender];
        require(user.isActive, "FeeCollector: 请先注册");

        user.stakedAmount += msg.value;
        totalStaked += msg.value;

        // 每 1 ETH 质押 = 1% 折扣，上限 50%
        uint256 newDiscount = (user.stakedAmount / 1 ether) * stakingDiscountRate;
        if (newDiscount > 50) newDiscount = 50;
        user.discount = newDiscount;

        emit Staked(msg.sender, msg.value, newDiscount);
    }

    function unstake(uint256 amount) external nonReentrant {
        UserInfo storage user = users[msg.sender];
        require(user.stakedAmount >= amount, "FeeCollector: 质押不足");

        user.stakedAmount -= amount;
        totalStaked -= amount;

        // 重新计算折扣
        uint256 newDiscount = (user.stakedAmount / 1 ether) * stakingDiscountRate;
        if (newDiscount > 50) newDiscount = 50;
        user.discount = newDiscount;

        (bool success, ) = msg.sender.call{value: amount}("");
        require(success, "FeeCollector: 提现失败");

        emit Unstaked(msg.sender, amount);
    }

    // === 费用收集 ===
    function collectFee(address user, uint256 amount, bytes32 txId) external payable onlyCollector {
        UserInfo storage userInfo = users[user];
        userInfo.totalFeesPaid += amount;
        totalRevenue += amount;

        emit FeeCollected(user, amount, txId, block.timestamp);
    }

    function collectBundleFee(address user, uint256 amount, uint256 txCount, bytes32 bundleId) external payable onlyCollector {
        UserInfo storage userInfo = users[user];
        userInfo.totalFeesPaid += amount;
        totalRevenue += amount;

        emit BundleFeeCollected(user, amount, txCount, bundleId, block.timestamp);
    }

    // === 收益分配 ===
    function distributeRevenue() external onlyOwner nonReentrant {
        uint256 balance = address(this).balance;
        require(balance > 0, "FeeCollector: 无可分配收益");

        // 协议费 → 国库
        uint256 protocolFee = balance * protocolFeePercent / 100;
        if (protocolFee > 0) {
            (bool success, ) = treasury.call{value: protocolFee}("");
            require(success, "FeeCollector: 国库转账失败");
            emit RevenueDistributed(treasury, protocolFee);
        }

        // 剩余按份额分配
        uint256 remaining = balance - protocolFee;
        for (uint256 i = 0; i < revenueRecipients.length && remaining > 0; i++) {
            uint256 share = remaining * revenueShares[i] / 10000;
            if (share > 0) {
                (bool success, ) = revenueRecipients[i].call{value: share}("");
                if (success) {
                    emit RevenueDistributed(revenueRecipients[i], share);
                }
            }
        }
    }

    // === 查询 ===
    function getUserDiscount(address user) external view returns (uint256) {
        return users[user].discount;
    }

    function getUserTier(address user) external view returns (Tier) {
        return users[user].tier;
    }

    function getUserInfo(address user) external view returns (UserInfo memory) {
        return users[user];
    }

    function getAllUsers() external view returns (address[] memory) {
        return allUsers;
    }

    function getUserCount() external view returns (uint256) {
        return allUsers.length;
    }

    // === 管理 ===
    function setAuthorizedCollector(address collector, bool authorized) external onlyOwner {
        authorizedCollectors[collector] = authorized;
    }

    function setTreasury(address _treasury) external onlyOwner {
        require(_treasury != address(0), "FeeCollector: 无效地址");
        treasury = _treasury;
    }

    function setProtocolFeePercent(uint256 _percent) external onlyOwner {
        require(_percent <= 50, "FeeCollector: 协议费不能超过 50%");
        protocolFeePercent = _percent;
    }

    function setRevenueRecipients(address[] calldata recipients, uint256[] calldata shares) external onlyOwner {
        require(recipients.length == shares.length, "FeeCollector: 数组长度不匹配");
        uint256 total = 0;
        for (uint256 i = 0; i < shares.length; i++) total += shares[i];
        require(total == 10000, "FeeCollector: 份额总和必须为 10000");
        revenueRecipients = recipients;
        revenueShares = shares;
    }

    receive() external payable {}
}
