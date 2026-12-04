// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {LinaAccount} from "./LinaAccount.sol";

/// @notice Deploys one LinaAccount per holder as an EIP-1167 clone with CREATE2, and is the registry of
/// eligible holders ("cotistas elegíveis") read by LinaShareV2. Only the issuer onboards holders.
/// The CREATE2 salt binds the keys and the delay, so a predicted address can only ever hold that configuration:
///   salt = keccak256(abi.encode(userSalt, ownerQx, ownerQy, guardianQx, guardianQy, recoveryDelay))
contract LinaAccountFactory is Ownable {
    address public immutable implementation;
    mapping(address account => bool created) public isAccount;

    event AccountCreated(address indexed account, bytes32 indexed userSalt, bytes32 ownerQx, bytes32 ownerQy, bytes32 guardianQx, bytes32 guardianQy, uint256 recoveryDelay);

    constructor(address issuer) Ownable(issuer) {
        implementation = address(new LinaAccount());
    }

    function predictAddress(bytes32 userSalt, bytes32 qx, bytes32 qy, bytes32 gx, bytes32 gy, uint256 delay) public view returns (address) {
        return Clones.predictDeterministicAddress(implementation, _salt(userSalt, qx, qy, gx, gy, delay));
    }

    /// @notice Idempotent: returns the existing account if it was already created with the same parameters.
    function createAccount(bytes32 userSalt, bytes32 qx, bytes32 qy, bytes32 gx, bytes32 gy, uint256 delay) external onlyOwner returns (address account) {
        account = predictAddress(userSalt, qx, qy, gx, gy, delay);
        if (isAccount[account]) return account;
        Clones.cloneDeterministic(implementation, _salt(userSalt, qx, qy, gx, gy, delay));
        LinaAccount(account).initialize(qx, qy, gx, gy, delay);
        isAccount[account] = true;
        emit AccountCreated(account, userSalt, qx, qy, gx, gy, delay);
    }

    function _salt(bytes32 userSalt, bytes32 qx, bytes32 qy, bytes32 gx, bytes32 gy, uint256 delay) private pure returns (bytes32) {
        return keccak256(abi.encode(userSalt, qx, qy, gx, gy, delay));
    }
}
