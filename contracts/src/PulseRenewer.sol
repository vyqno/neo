// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IPulseRegistry {
    function renew(uint256 anyId, uint64 newExpiry) external;
    function getExpiry(uint256 anyId) external view returns (uint64);
}

/// @title PulseRenewer
/// @notice The only way to extend `alive.neo.vyqno.eth`: one fixed step per revenue statement signed
///         by Guard. It cannot revive an expired pulse. It needs the renew role on Neo's registry.
/// @dev The contract cannot see the revenue itself (it happens on Hedera), so it trusts Guard.
contract PulseRenewer {
    uint64 public constant MAX_AHEAD = 1 days;
    uint256 private constant ALIVE = uint256(keccak256("alive"));

    IPulseRegistry public immutable registry;
    address public immutable owner;
    uint64 public immutable step;
    address public guard;
    mapping(bytes32 => bool) public used;

    event Beat(bytes32 indexed statement, uint64 expiry);
    event GuardSet(address guard);

    error NotAllowed();
    error NotGuard();
    error StatementUsed();
    error Dead();
    error TooFarAhead();

    constructor(IPulseRegistry registry_, address owner_, uint64 step_) {
        registry = registry_;
        owner = owner_;
        step = step_;
    }

    function setGuard(address guard_) external {
        if (msg.sender != owner) revert NotAllowed();
        guard = guard_;
        emit GuardSet(guard_);
    }

    /// @notice The hash Guard signs. Bound to this chain and this contract.
    function digest(bytes32 statement) public view returns (bytes32) {
        bytes32 inner = keccak256(abi.encode(block.chainid, address(this), statement));
        return keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", inner));
    }

    function beat(bytes32 statement, bytes calldata signature) external {
        if (used[statement]) revert StatementUsed();
        address signer = _recover(digest(statement), signature);
        if (signer == address(0) || signer != guard) revert NotGuard();

        uint64 current = registry.getExpiry(ALIVE);
        if (current <= block.timestamp) revert Dead();
        uint64 next = current + step;
        if (next > block.timestamp + MAX_AHEAD) revert TooFarAhead();

        used[statement] = true;
        emit Beat(statement, next);
        registry.renew(ALIVE, next);
    }

    function _recover(bytes32 hash, bytes calldata signature) private pure returns (address) {
        if (signature.length != 65) return address(0);
        bytes32 r = bytes32(signature[0:32]);
        bytes32 s = bytes32(signature[32:64]);
        return ecrecover(hash, uint8(signature[64]), r, s);
    }
}
