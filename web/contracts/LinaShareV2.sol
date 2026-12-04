// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

interface ILinaAccountRegistry {
    function isAccount(address account) external view returns (bool);
}

/// @notice Fictional testnet shares (v2). The issuer only mints (once per Pix order) and publishes the NAV.
/// Holders move or redeem their own shares as msg.sender, i.e. through their LinaAccount.execute signed by
/// their passkey. There is no issuer path to move or burn a holder's shares. Only accounts created by the
/// LinaAccountFactory may hold shares. Outflows (transfers + redemptions) are limited to 5 shares per
/// account per Brasília day (UTC-3).
contract LinaShareV2 is ERC20, Ownable {
    uint256 public constant MAX_MINT_PER_ORDER = 100 ether;
    uint256 public constant DAILY_OUTFLOW_LIMIT = 5 ether;
    ILinaAccountRegistry public immutable registry;

    /// @notice Redemption value per share in BRL with 6 decimals (48_500000 = R$ 48,50).
    uint256 public navE6;
    uint256 public navUpdatedAt;

    struct Redemption {
        address account;
        uint256 amount;
        uint256 navE6;
        uint256 timestamp;
    }

    mapping(bytes32 orderId => bool issued) public issuedOrders;
    mapping(bytes32 transferId => bool moved) public transferredOrders;
    mapping(bytes32 redemptionId => Redemption) public redemptions;
    mapping(address account => mapping(uint256 brasiliaDay => uint256 quantity)) public dailyOutflow;

    error InvalidOrderId();
    error InvalidAmount();
    error InvalidNav();
    error OrderAlreadyIssued(bytes32 orderId);
    error OrderAlreadyTransferred(bytes32 transferId);
    error AlreadyRedeemed(bytes32 redemptionId);
    error NotEligible(address account);
    error DailyOutflowLimitExceeded(address account, uint256 requested, uint256 remaining);
    error AllowancesDisabled();

    event OrderIssued(bytes32 indexed orderId, address indexed account, uint256 amount);
    event OrderTransferred(bytes32 indexed transferId, address indexed from, address indexed to, uint256 amount);
    event Redeemed(address indexed account, bytes32 indexed redemptionId, uint256 amount, uint256 navE6, uint256 timestamp);
    event NavUpdated(uint256 navE6, uint256 timestamp);

    constructor(address issuer, ILinaAccountRegistry registry_, uint256 initialNavE6) ERC20("Lina Treasury Share v2", "LINA2") Ownable(issuer) {
        registry = registry_;
        _setNav(initialNavE6);
    }

    // ---------------------------------------------------------------- issuer

    function mintOrder(bytes32 orderId, address account, uint256 amount) external onlyOwner {
        if (orderId == 0) revert InvalidOrderId();
        if (amount == 0 || amount > MAX_MINT_PER_ORDER) revert InvalidAmount();
        if (issuedOrders[orderId]) revert OrderAlreadyIssued(orderId);
        issuedOrders[orderId] = true;
        _mint(account, amount); // eligibility checked in _update
        emit OrderIssued(orderId, account, amount);
    }

    function setNav(uint256 newNavE6) external onlyOwner {
        _setNav(newNavE6);
    }

    // ---------------------------------------------------------------- holder (msg.sender)

    /// @notice Transfer with an idempotency key. Plain transfer() also works and is limited the same way.
    function transferOrder(bytes32 transferId, address to, uint256 amount) external {
        if (transferId == 0) revert InvalidOrderId();
        if (transferredOrders[transferId]) revert OrderAlreadyTransferred(transferId);
        transferredOrders[transferId] = true;
        _transfer(msg.sender, to, amount);
        emit OrderTransferred(transferId, msg.sender, to, amount);
    }

    /// @notice Burns the caller's shares once per redemptionId, at the current NAV.
    function redeem(bytes32 redemptionId, uint256 amount) external {
        if (redemptionId == 0) revert InvalidOrderId();
        if (amount == 0) revert InvalidAmount();
        if (redemptions[redemptionId].account != address(0)) revert AlreadyRedeemed(redemptionId);
        redemptions[redemptionId] = Redemption(msg.sender, amount, navE6, block.timestamp);
        _consumeOutflow(msg.sender, amount);
        _burn(msg.sender, amount);
        emit Redeemed(msg.sender, redemptionId, amount, navE6, block.timestamp);
    }

    function approve(address, uint256) public pure override returns (bool) {
        revert AllowancesDisabled();
    }

    function transferFrom(address, address, uint256) public pure override returns (bool) {
        revert AllowancesDisabled();
    }

    // ---------------------------------------------------------------- views

    function dailyOutflowRemaining(address account) external view returns (uint256) {
        uint256 spent = dailyOutflow[account][brasiliaDay()];
        return spent >= DAILY_OUTFLOW_LIMIT ? 0 : DAILY_OUTFLOW_LIMIT - spent;
    }

    function brasiliaDay() public view returns (uint256) {
        return (block.timestamp - 3 hours) / 1 days;
    }

    // ---------------------------------------------------------------- internals

    function _setNav(uint256 newNavE6) private {
        if (newNavE6 == 0) revert InvalidNav();
        navE6 = newNavE6;
        navUpdatedAt = block.timestamp;
        emit NavUpdated(newNavE6, block.timestamp);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (to != address(0) && !registry.isAccount(to)) revert NotEligible(to);
        // Transfers spend the sender's limit; burns are charged once in redeem(); mints are free.
        if (from != address(0) && to != address(0)) _consumeOutflow(from, value);
        super._update(from, to, value);
    }

    function _consumeOutflow(address account, uint256 value) private {
        uint256 day = brasiliaDay();
        uint256 spent = dailyOutflow[account][day];
        uint256 remaining = spent >= DAILY_OUTFLOW_LIMIT ? 0 : DAILY_OUTFLOW_LIMIT - spent;
        if (value > remaining) revert DailyOutflowLimitExceeded(account, value, remaining);
        dailyOutflow[account][day] = spent + value;
    }
}
