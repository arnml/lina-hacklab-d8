// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @notice Fictional testnet shares. Issuance is bound to one unique Pix order ID.
contract LinaShare is ERC20, Ownable {
    uint256 public constant MAX_SUPPLY = 100 ether;
    mapping(bytes32 orderId => bool issued) public issuedOrders;

    error OrderAlreadyIssued(bytes32 orderId);
    error InvalidOrderId();
    error SupplyCapExceeded();

    event OrderIssued(bytes32 indexed orderId, address indexed recipient, uint256 quantity);

    constructor(address issuer) ERC20("Lina Treasury Share", "LINA") Ownable(issuer) {}

    function mintOrder(bytes32 orderId, address recipient, uint256 quantity) external onlyOwner {
        if (orderId == bytes32(0)) revert InvalidOrderId();
        if (issuedOrders[orderId]) revert OrderAlreadyIssued(orderId);
        if (totalSupply() + quantity > MAX_SUPPLY) revert SupplyCapExceeded();
        issuedOrders[orderId] = true;
        _mint(recipient, quantity);
        emit OrderIssued(orderId, recipient, quantity);
    }
}
