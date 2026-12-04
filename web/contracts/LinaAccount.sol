// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {WebAuthn} from "@openzeppelin/contracts/utils/cryptography/WebAuthn.sol";

/// @notice Smart account of one Lina holder, controlled by a WebAuthn passkey (P-256).
/// Anyone may relay a call (the relayer pays gas: sponsored gas), but every state-changing action
/// needs a passkey assertion over an exact challenge. Deployed as an EIP-1167 clone by LinaAccountFactory.
///
/// Challenges (32 bytes; the WebAuthn clientDataJSON.challenge is base64url(challenge) without padding):
///   execute: keccak256(abi.encode(EXECUTE_TYPEHASH, block.chainid, address(this), nonce, target, keccak256(data)))
///   recover: keccak256(abi.encode(RECOVER_TYPEHASH, block.chainid, address(this), nonce, newQx, newQy))
///   cancel:  keccak256(abi.encode(CANCEL_TYPEHASH,  block.chainid, address(this), nonce, pendingQx, pendingQy))
/// The single `nonce` is consumed by every signed action and by finalizeRecovery.
contract LinaAccount {
    bytes32 public constant EXECUTE_TYPEHASH = keccak256("LinaAccount.execute");
    bytes32 public constant RECOVER_TYPEHASH = keccak256("LinaAccount.recover");
    bytes32 public constant CANCEL_TYPEHASH = keccak256("LinaAccount.cancelRecovery");
    uint256 public constant MAX_RECOVERY_DELAY = 30 days;

    address public factory;
    bytes32 public ownerQx;
    bytes32 public ownerQy;
    bytes32 public guardianQx;
    bytes32 public guardianQy;
    uint256 public nonce;
    uint256 public recoveryDelay;

    bytes32 public pendingQx;
    bytes32 public pendingQy;
    uint256 public recoveryReadyAt; // 0 = no pending recovery

    event Initialized(address indexed factory, bytes32 ownerQx, bytes32 ownerQy, bytes32 guardianQx, bytes32 guardianQy, uint256 recoveryDelay);
    event Executed(uint256 indexed nonce, address indexed target, bytes32 dataHash, bytes result);
    event RecoveryStarted(uint256 indexed nonce, bytes32 newQx, bytes32 newQy, uint256 readyAt);
    event RecoveryCancelled(uint256 indexed nonce, bytes32 newQx, bytes32 newQy);
    event RecoveryFinalized(bytes32 oldQx, bytes32 oldQy, bytes32 newQx, bytes32 newQy);
    event GuardianChanged(bytes32 guardianQx, bytes32 guardianQy);

    error AlreadyInitialized();
    error InvalidKey();
    error InvalidDelay();
    error InvalidSignature();
    error OnlySelf();
    error RecoveryAlreadyPending();
    error NoPendingRecovery();
    error RecoveryNotReady(uint256 readyAt);

    /// @dev The implementation itself is locked; clones are initialized by the factory in the same tx.
    constructor() {
        factory = address(this);
    }

    function initialize(bytes32 qx, bytes32 qy, bytes32 gx, bytes32 gy, uint256 delay) external {
        if (factory != address(0)) revert AlreadyInitialized();
        if (qx == 0 || qy == 0 || gx == 0 || gy == 0 || (qx == gx && qy == gy)) revert InvalidKey();
        if (delay == 0 || delay > MAX_RECOVERY_DELAY) revert InvalidDelay();
        factory = msg.sender;
        (ownerQx, ownerQy, guardianQx, guardianQy, recoveryDelay) = (qx, qy, gx, gy, delay);
        emit Initialized(msg.sender, qx, qy, gx, gy, delay);
    }

    // ---------------------------------------------------------------- challenges

    function executeChallenge(address target, bytes calldata data) public view returns (bytes32) {
        return keccak256(abi.encode(EXECUTE_TYPEHASH, block.chainid, address(this), nonce, target, keccak256(data)));
    }

    function recoverChallenge(bytes32 newQx, bytes32 newQy) public view returns (bytes32) {
        return keccak256(abi.encode(RECOVER_TYPEHASH, block.chainid, address(this), nonce, newQx, newQy));
    }

    function cancelChallenge() public view returns (bytes32) {
        return keccak256(abi.encode(CANCEL_TYPEHASH, block.chainid, address(this), nonce, pendingQx, pendingQy));
    }

    // ---------------------------------------------------------------- owner

    /// @notice Calls `target` with `data` as this account. Needs the owner's passkey over executeChallenge.
    function execute(address target, bytes calldata data, WebAuthn.WebAuthnAuth calldata auth) external returns (bytes memory result) {
        bytes32 challenge = executeChallenge(target, data);
        if (!WebAuthn.verify(abi.encodePacked(challenge), auth, ownerQx, ownerQy)) revert InvalidSignature();
        uint256 used = nonce++;
        bool ok;
        (ok, result) = target.call(data);
        if (!ok) {
            assembly ("memory-safe") {
                revert(add(result, 0x20), mload(result))
            }
        }
        emit Executed(used, target, keccak256(data), result);
    }

    /// @notice Owner replaces the guardian key. Call it through execute(address(this), ...).
    function setGuardian(bytes32 gx, bytes32 gy) external {
        if (msg.sender != address(this)) revert OnlySelf();
        if (gx == 0 || gy == 0 || (gx == ownerQx && gy == ownerQy)) revert InvalidKey();
        (guardianQx, guardianQy) = (gx, gy);
        emit GuardianChanged(gx, gy);
    }

    /// @notice The current owner stops a pending recovery with its passkey over cancelChallenge.
    function cancelRecovery(WebAuthn.WebAuthnAuth calldata auth) external {
        if (recoveryReadyAt == 0) revert NoPendingRecovery();
        if (!WebAuthn.verify(abi.encodePacked(cancelChallenge()), auth, ownerQx, ownerQy)) revert InvalidSignature();
        uint256 used = nonce++;
        emit RecoveryCancelled(used, pendingQx, pendingQy);
        _clearPending();
    }

    // ---------------------------------------------------------------- guardian

    /// @notice The guardian proposes a new owner key with its passkey over recoverChallenge. Starts the timelock.
    function startRecovery(bytes32 newQx, bytes32 newQy, WebAuthn.WebAuthnAuth calldata auth) external {
        if (recoveryReadyAt != 0) revert RecoveryAlreadyPending();
        if (newQx == 0 || newQy == 0 || (newQx == guardianQx && newQy == guardianQy)) revert InvalidKey();
        if (!WebAuthn.verify(abi.encodePacked(recoverChallenge(newQx, newQy)), auth, guardianQx, guardianQy)) revert InvalidSignature();
        uint256 used = nonce++;
        uint256 readyAt = block.timestamp + recoveryDelay;
        (pendingQx, pendingQy, recoveryReadyAt) = (newQx, newQy, readyAt);
        emit RecoveryStarted(used, newQx, newQy, readyAt);
    }

    /// @notice After the delay, anyone completes the rotation. Same address and balance, new key.
    function finalizeRecovery() external {
        uint256 readyAt = recoveryReadyAt;
        if (readyAt == 0) revert NoPendingRecovery();
        if (block.timestamp < readyAt) revert RecoveryNotReady(readyAt);
        emit RecoveryFinalized(ownerQx, ownerQy, pendingQx, pendingQy);
        (ownerQx, ownerQy) = (pendingQx, pendingQy);
        nonce++; // invalidates any assertion prepared for the old key
        _clearPending();
    }

    function _clearPending() private {
        (pendingQx, pendingQy, recoveryReadyAt) = (0, 0, 0);
    }
}
