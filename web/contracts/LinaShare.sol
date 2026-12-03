// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @notice Fictional testnet shares. Issuance is bound to one unique Pix order ID.
contract LinaShare is ERC20, Ownable {
    uint256 public constant MAX_SUPPLY = 100 ether;
    uint256 public constant DAILY_OUTFLOW_LIMIT = 5 ether;
    mapping(bytes32 orderId => bool issued) public issuedOrders;
    mapping(bytes32 redemptionId => bool redeemed) public redeemedOrders;
    mapping(address account => mapping(uint256 brasiliaDay => uint256 quantity)) public dailyOutflow;

    error OrderAlreadyIssued(bytes32 orderId);
    error OrderAlreadyRedeemed(bytes32 redemptionId);
    error InvalidOrderId();
    error SupplyCapExceeded();
    error DailyOutflowLimitExceeded(address account, uint256 requested, uint256 remaining);

    event OrderIssued(bytes32 indexed orderId, address indexed recipient, uint256 quantity);
    event OrderRedeemed(bytes32 indexed redemptionId, address indexed holder, uint256 quantity);

    constructor(address issuer) ERC20("Lina Treasury Share", "LINA") Ownable(issuer) {}

    function mintOrder(bytes32 orderId, address recipient, uint256 quantity) external onlyOwner {
        if (orderId == bytes32(0)) revert InvalidOrderId();
        if (issuedOrders[orderId]) revert OrderAlreadyIssued(orderId);
        if (totalSupply() + quantity > MAX_SUPPLY) revert SupplyCapExceeded();
        issuedOrders[orderId] = true;
        _mint(recipient, quantity);
        emit OrderIssued(orderId, recipient, quantity);
    }

    /// @notice Burns shares for one unique redemption ID. Replaying an ID reverts.
    function redeemOrder(bytes32 redemptionId, address holder, uint256 quantity) external onlyOwner {
        if (redemptionId == bytes32(0)) revert InvalidOrderId();
        if (redeemedOrders[redemptionId]) revert OrderAlreadyRedeemed(redemptionId);
        redeemedOrders[redemptionId] = true;
        _burn(holder, quantity);
        emit OrderRedeemed(redemptionId, holder, quantity);
    }

    function dailyOutflowRemaining(address account) external view returns (uint256) {
        uint256 brasiliaDay = _brasiliaDay();
        uint256 spent = dailyOutflow[account][brasiliaDay];
        return spent >= DAILY_OUTFLOW_LIMIT ? 0 : DAILY_OUTFLOW_LIMIT - spent;
    }

    function _brasiliaDay() private view returns (uint256) {
        uint256 localTimestamp = block.timestamp > 3 hours ? block.timestamp - 3 hours : 0;
        return localTimestamp / 1 days;
    }

    function _update(address from, address to, uint256 value) internal override {
        // Receiving, minting, refunding from the contract, and final burning do not consume a user's limit.
        if (from != address(0) && to != address(0) && from != address(this)) {
            uint256 day = _brasiliaDay();
            uint256 spent = dailyOutflow[from][day];
            uint256 remaining = spent >= DAILY_OUTFLOW_LIMIT ? 0 : DAILY_OUTFLOW_LIMIT - spent;
            if (value > remaining) revert DailyOutflowLimitExceeded(from, value, remaining);
            dailyOutflow[from][day] = spent + value;
        }
        super._update(from, to, value);
    }
}
