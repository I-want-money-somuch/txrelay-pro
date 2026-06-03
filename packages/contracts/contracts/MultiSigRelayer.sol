// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title MultiSigRelayer – 多签中继器
 * @notice 去中心化中继节点网络，需要多个中继器签名才能执行交易
 * @dev 防止单点故障和作恶：m-of-n 签名方案
 */
contract MultiSigRelayer is Ownable, ReentrancyGuard {
    // === 事件 ===
    event RelayerAdded(address indexed relayer, string name);
    event RelayerRemoved(address indexed relayer);
    event ThresholdUpdated(uint256 oldThreshold, uint256 newThreshold);
    event TransactionProposed(
        bytes32 indexed txId, address indexed proposer,
        address target, uint256 value, uint256 deadline
    );
    event TransactionApproved(bytes32 indexed txId, address indexed approver);
    event TransactionExecuted(bytes32 indexed txId, address indexed executor);
    event TransactionRevoked(bytes32 indexed txId, address indexed revoker);
    event TransactionCancelled(bytes32 indexed txId);

    // === 数据结构 ===
    struct RelayTx {
        address target;
        uint256 value;
        bytes data;
        uint256 proposedAt;
        uint256 deadline;
        address proposer;
        mapping(address => bool) approvals;
        uint256 approvalCount;
        bool executed;
        bool cancelled;
    }

    // === 状态 ===
    address[] public relayers;
    mapping(address => bool) public isRelayer;
    mapping(address => string) public relayerNames;
    uint256 public threshold;
    uint256 public nonce;
    uint256 public defaultDeadline = 1 hours;

    mapping(bytes32 => RelayTx) private transactions;
    bytes32[] public pendingTxIds;
    mapping(bytes32 => uint256) public pendingTxIndex;

    uint256 public totalExecuted;
    uint256 public totalProposed;
    mapping(address => uint256) public relayerExecuted;

    constructor(address[] memory _relayers, uint256 _threshold) Ownable(msg.sender) {
        require(_relayers.length >= _threshold, "MultiSig: threshold > relayers");
        require(_threshold >= 2, "MultiSig: threshold must be >= 2");

        for (uint256 i = 0; i < _relayers.length; i++) {
            require(_relayers[i] != address(0), "MultiSig: zero address");
            require(!isRelayer[_relayers[i]], "MultiSig: duplicate relayer");
            relayers.push(_relayers[i]);
            isRelayer[_relayers[i]] = true;
            relayerNames[_relayers[i]] = string(abi.encodePacked("Relayer #", _uint2str(i + 1)));
        }

        threshold = _threshold;
    }

    modifier onlyRelayer() {
        require(isRelayer[msg.sender], "MultiSig: not a relayer");
        _;
    }

    modifier txExists(bytes32 txId) {
        require(transactions[txId].proposedAt > 0, "MultiSig: tx does not exist");
        _;
    }

    modifier notExecuted(bytes32 txId) {
        require(!transactions[txId].executed, "MultiSig: tx already executed");
        _;
    }

    modifier notCancelled(bytes32 txId) {
        require(!transactions[txId].cancelled, "MultiSig: tx cancelled");
        _;
    }

    modifier notExpired(bytes32 txId) {
        require(block.timestamp <= transactions[txId].deadline, "MultiSig: tx expired");
        _;
    }

    // === 中继器管理 ===
    function addRelayer(address relayer, string calldata name) external onlyOwner {
        require(!isRelayer[relayer], "MultiSig: already a relayer");
        relayers.push(relayer);
        isRelayer[relayer] = true;
        relayerNames[relayer] = name;
        emit RelayerAdded(relayer, name);
    }

    function removeRelayer(address relayer) external onlyOwner {
        require(isRelayer[relayer], "MultiSig: not a relayer");
        require(relayers.length - 1 >= threshold, "MultiSig: would break threshold");

        isRelayer[relayer] = false;
        // Remove from array
        for (uint256 i = 0; i < relayers.length; i++) {
            if (relayers[i] == relayer) {
                relayers[i] = relayers[relayers.length - 1];
                relayers.pop();
                break;
            }
        }
        emit RelayerRemoved(relayer);
    }

    function updateThreshold(uint256 _newThreshold) external onlyOwner {
        require(_newThreshold >= 2, "MultiSig: min 2");
        require(_newThreshold <= relayers.length, "MultiSig: threshold > relayers");
        emit ThresholdUpdated(threshold, _newThreshold);
        threshold = _newThreshold;
    }

    // === 交易提议 ===
    function proposeTransaction(
        address target,
        uint256 value,
        bytes calldata data
    ) external onlyRelayer returns (bytes32 txId) {
        require(target != address(0), "MultiSig: zero target");

        txId = keccak256(abi.encodePacked(target, value, data, nonce, block.timestamp));
        nonce++;

        RelayTx storage newTx = transactions[txId];
        newTx.target = target;
        newTx.value = value;
        newTx.data = data;
        newTx.proposedAt = block.timestamp;
        newTx.deadline = block.timestamp + defaultDeadline;
        newTx.proposer = msg.sender;
        newTx.approvals[msg.sender] = true;
        newTx.approvalCount = 1;

        pendingTxIndex[txId] = pendingTxIds.length;
        pendingTxIds.push(txId);
        totalProposed++;

        emit TransactionProposed(txId, msg.sender, target, value, newTx.deadline);
    }

    // === 审批 ===
    function approveTransaction(bytes32 txId)
        external
        onlyRelayer
        txExists(txId)
        notExecuted(txId)
        notCancelled(txId)
        notExpired(txId)
    {
        RelayTx storage tx_ = transactions[txId];
        require(!tx_.approvals[msg.sender], "MultiSig: already approved");

        tx_.approvals[msg.sender] = true;
        tx_.approvalCount++;

        emit TransactionApproved(txId, msg.sender);

        // 达到阈值 → 自动执行
        if (tx_.approvalCount >= threshold) {
            _executeTransaction(txId);
        }
    }

    // === 执行 ===
    function executeTransaction(bytes32 txId)
        external
        onlyRelayer
        txExists(txId)
        notExecuted(txId)
        notCancelled(txId)
        notExpired(txId)
    {
        RelayTx storage tx_ = transactions[txId];
        require(tx_.approvalCount >= threshold, "MultiSig: insufficient approvals");
        _executeTransaction(txId);
    }

    function _executeTransaction(bytes32 txId) internal nonReentrant {
        RelayTx storage tx_ = transactions[txId];
        tx_.executed = true;

        (bool success, ) = tx_.target.call{value: tx_.value}(tx_.data);
        require(success, "MultiSig: tx execution failed");

        totalExecuted++;
        relayerExecuted[msg.sender]++;

        emit TransactionExecuted(txId, msg.sender);
    }

    // === 撤销/取消 ===
    function revokeApproval(bytes32 txId)
        external
        onlyRelayer
        txExists(txId)
        notExecuted(txId)
        notCancelled(txId)
    {
        RelayTx storage tx_ = transactions[txId];
        require(tx_.approvals[msg.sender], "MultiSig: not approved");

        tx_.approvals[msg.sender] = false;
        tx_.approvalCount--;

        emit TransactionRevoked(txId, msg.sender);
    }

    function cancelTransaction(bytes32 txId)
        external
        onlyRelayer
        txExists(txId)
        notExecuted(txId)
    {
        require(transactions[txId].proposer == msg.sender, "MultiSig: only proposer");
        transactions[txId].cancelled = true;
        emit TransactionCancelled(txId);
    }

    // === 查询 ===
    function getTransaction(bytes32 txId) external view returns (
        address target, uint256 value, uint256 proposedAt,
        uint256 deadline, uint256 approvalCount, bool executed, bool cancelled
    ) {
        RelayTx storage tx_ = transactions[txId];
        return (tx_.target, tx_.value, tx_.proposedAt, tx_.deadline, tx_.approvalCount, tx_.executed, tx_.cancelled);
    }

    function getApproval(bytes32 txId, address relayer) external view returns (bool) {
        return transactions[txId].approvals[relayer];
    }

    function getRelayerCount() external view returns (uint256) {
        return relayers.length;
    }

    function getPendingCount() external view returns (uint256) {
        return pendingTxIds.length;
    }

    function getPendingTransactions(uint256 offset, uint256 limit) external view returns (bytes32[] memory ids) {
        uint256 end = offset + limit;
        if (end > pendingTxIds.length) end = pendingTxIds.length;
        if (offset >= end) return new bytes32[](0);

        ids = new bytes32[](end - offset);
        for (uint256 i = offset; i < end; i++) {
            ids[i - offset] = pendingTxIds[i];
        }
    }

    function setDefaultDeadline(uint256 _deadline) external onlyOwner {
        require(_deadline >= 10 minutes && _deadline <= 7 days, "MultiSig: 10min-7d");
        defaultDeadline = _deadline;
    }

    function _uint2str(uint256 _i) internal pure returns (string memory) {
        if (_i == 0) return "0";
        uint256 j = _i; uint256 len;
        while (j != 0) { len++; j /= 10; }
        bytes memory bstr = new bytes(len);
        while (_i != 0) { len--; bstr[len] = bytes1(uint8(48 + _i % 10)); _i /= 10; }
        return string(bstr);
    }

    receive() external payable {}
}
