// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "./FeeCollector.sol";

/**
 * @title TxRelay – 高级交易中继合约
 * @notice 支持付费私有中继、交易捆绑、MEV 保护的交易中继器
 * @dev 用户通过此合约提交交易，支付中继费用，获得保护的交易执行
 */
contract TxRelay is Ownable, ReentrancyGuard, Pausable {
    FeeCollector public feeCollector;

    // === 事件 ===
    event TransactionRelayed(
        bytes32 indexed txId,
        address indexed user,
        address target,
        uint256 value,
        uint256 fee,
        bool mevProtected,
        uint256 timestamp
    );

    event BundleRelayed(
        bytes32 indexed bundleId,
        address indexed user,
        uint256 txCount,
        uint256 totalFee,
        uint256 timestamp
    );

    event RelayerRegistered(address indexed relayer, string name);
    event RelayerRemoved(address indexed relayer);

    // === 状态变量 ===
    uint256 public relayCount;
    uint256 public totalFeesCollected;
    uint256 public minRelayFee = 0.0001 ether;

    mapping(address => bool) public authorizedRelayers;
    mapping(address => uint256) public userTxCount;
    mapping(bytes32 => bool) public processedTxs;

    // === 修饰器 ===
    modifier onlyRelayer() {
        require(authorizedRelayers[msg.sender], "TxRelay: 未授权的中继器");
        _;
    }

    modifier validTarget(address target) {
        require(target != address(0), "TxRelay: 无效的目标地址");
        require(target != address(this), "TxRelay: 不能调用自身");
        _;
    }

    constructor(address _feeCollector) Ownable(msg.sender) {
        require(_feeCollector != address(0), "TxRelay: 无效的 FeeCollector 地址");
        feeCollector = FeeCollector(_feeCollector);
    }

    // === 中继器管理 ===
    function registerRelayer(address relayer, string calldata name) external onlyOwner {
        authorizedRelayers[relayer] = true;
        emit RelayerRegistered(relayer, name);
    }

    function removeRelayer(address relayer) external onlyOwner {
        authorizedRelayers[relayer] = false;
        emit RelayerRemoved(relayer);
    }

    // === 核心功能：单笔交易中继 ===
    function relayTransaction(
        address target,
        bytes calldata data,
        uint256 value,
        bool mevProtected
    )
        external
        payable
        nonReentrant
        whenNotPaused
        onlyRelayer
        validTarget(target)
        returns (bytes32 txId, bool success)
    {
        // 计算费用
        uint256 fee = calculateFee(msg.sender, mevProtected);
        require(msg.value >= fee + value, "TxRelay: 费用不足");

        // 生成交易 ID
        txId = keccak256(abi.encodePacked(target, data, value, block.timestamp, relayCount));
        require(!processedTxs[txId], "TxRelay: 交易已处理");
        processedTxs[txId] = true;

        // 执行交易
        if (value > 0) {
            (success, ) = target.call{value: value}(data);
        } else {
            (success, ) = target.call(data);
        }

        require(success, "TxRelay: 交易执行失败");

        // 收取费用
        uint256 feeAmount = msg.value - value;
        if (feeAmount > 0) {
            (bool feeSuccess, ) = address(feeCollector).call{value: feeAmount}(
                abi.encodeWithSignature("collectFee(address,uint256,bytes32)", msg.sender, feeAmount, txId)
            );
            require(feeSuccess, "TxRelay: 费用收取失败");
            totalFeesCollected += feeAmount;
        }

        relayCount++;
        userTxCount[msg.sender]++;

        emit TransactionRelayed(txId, msg.sender, target, value, feeAmount, mevProtected, block.timestamp);
    }

    // === 核心功能：交易捆绑中继 ===
    function relayBundle(
        address[] calldata targets,
        bytes[] calldata dataList,
        uint256[] calldata values,
        bool mevProtected
    )
        external
        payable
        nonReentrant
        whenNotPaused
        onlyRelayer
        returns (bytes32 bundleId, bool[] memory results)
    {
        require(targets.length == dataList.length && targets.length == values.length, "TxRelay: 数组长度不匹配");
        require(targets.length <= 50, "TxRelay: 捆绑最多 50 笔交易");

        bundleId = keccak256(abi.encodePacked(targets, dataList, values, block.timestamp));
        results = new bool[](targets.length);

        uint256 totalValue = 0;
        for (uint256 i = 0; i < values.length; i++) {
            totalValue += values[i];
        }

        // MEV 保护捆绑费用
        uint256 bundleFee = calculateBundleFee(msg.sender, targets.length, mevProtected);
        uint256 totalRequired = bundleFee + totalValue;
        require(msg.value >= totalRequired, "TxRelay: 捆绑费用不足");

        // 原子性执行
        for (uint256 i = 0; i < targets.length; i++) {
            require(targets[i] != address(0), "TxRelay: 无效目标");
            require(targets[i] != address(this), "TxRelay: 不能调用自身");

            bytes32 txId = keccak256(abi.encodePacked(targets[i], dataList[i], values[i], block.timestamp, i, bundleId));
            if (processedTxs[txId]) {
                results[i] = false;
                continue;
            }
            processedTxs[txId] = true;

            if (values[i] > 0) {
                (results[i], ) = targets[i].call{value: values[i]}(dataList[i]);
            } else {
                (results[i], ) = targets[i].call(dataList[i]);
            }

            require(results[i], string(abi.encodePacked("TxRelay: 捆绑交易 ", _uint2str(i), " 失败")));
            relayCount++;
            userTxCount[msg.sender]++;
        }

        // 收取捆绑费用
        uint256 feeAmount = msg.value - totalValue;
        if (feeAmount > 0) {
            (bool feeSuccess, ) = address(feeCollector).call{value: feeAmount}(
                abi.encodeWithSignature("collectBundleFee(address,uint256,uint256,bytes32)", msg.sender, feeAmount, targets.length, bundleId)
            );
            require(feeSuccess, "TxRelay: 捆绑费用收取失败");
            totalFeesCollected += feeAmount;
        }

        emit BundleRelayed(bundleId, msg.sender, targets.length, feeAmount, block.timestamp);
    }

    // === 费用计算 ===
    function calculateFee(address user, bool mevProtected) public view returns (uint256) {
        uint256 baseFee = minRelayFee;
        if (mevProtected) {
            baseFee = baseFee * 2; // MEV 保护双倍费用
        }
        // VIP 用户折扣
        uint256 userDiscount = feeCollector.getUserDiscount(user);
        if (userDiscount > 0) {
            baseFee = baseFee * (100 - userDiscount) / 100;
        }
        return baseFee;
    }

    function calculateBundleFee(address user, uint256 txCount, bool mevProtected) public view returns (uint256) {
        uint256 singleFee = calculateFee(user, mevProtected);
        // 捆绑折扣: 2-10 笔 9 折, 11-25 笔 8 折, 26-50 笔 7 折
        uint256 discount = 100;
        if (txCount >= 26) discount = 70;
        else if (txCount >= 11) discount = 80;
        else if (txCount >= 2) discount = 90;
        return singleFee * txCount * discount / 100;
    }

    // === 管理函数 ===
    function setMinRelayFee(uint256 _newFee) external onlyOwner {
        minRelayFee = _newFee;
    }

    function setFeeCollector(address _newCollector) external onlyOwner {
        require(_newCollector != address(0), "TxRelay: 无效地址");
        feeCollector = FeeCollector(_newCollector);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    // === 工具函数 ===
    function _uint2str(uint256 _i) internal pure returns (string memory) {
        if (_i == 0) return "0";
        uint256 j = _i;
        uint256 len;
        while (j != 0) { len++; j /= 10; }
        bytes memory bstr = new bytes(len);
        uint256 k = len;
        while (_i != 0) { k--; bstr[k] = bytes1(uint8(48 + _i % 10)); _i /= 10; }
        return string(bstr);
    }

    receive() external payable {}
}
