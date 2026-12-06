// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

import {INeoRegistry} from "src/interfaces/INeoRegistry.sol";

/**
 * @title PulseRenewer
 * @notice The only way to extend `alive.neo.vyqno.eth`. Neo stays alive by talking to other agents:
 *         one fixed step per statement that Guard has signed, and each statement must count at least
 *         MIN_INTERACTIONS calls served or made. It cannot revive an expired pulse.
 * @dev    The calls happen off this chain (HTTP and Hedera), so the contract cannot count them itself.
 *         It trusts Guard's signature, and every statement names the public log range it summarises, so
 *         anyone can recount. The owner can always revive a dead pulse straight on the registry.
 *         The statement is an EIP-712 `Beat(bytes32 statement,uint32 interactions)`.
 * @custom:security-contact https://github.com/vyqno/neo
 */
contract PulseRenewer {
    /*//////////////////////////////////////////////////////////////
                                CONSTANTS
    //////////////////////////////////////////////////////////////*/

    uint64 public constant MAX_AHEAD = 1 days;

    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant BEAT_TYPEHASH = keccak256("Beat(bytes32 statement,uint32 interactions)");
    bytes32 private constant NAME_HASH = keccak256("NeoPulse");
    bytes32 private constant VERSION_HASH = keccak256("1");
    uint256 private constant ALIVE = uint256(keccak256("alive"));
    // Signatures with s above half the curve order are the malleable twin of a valid one.
    uint256 private constant HALF_ORDER = 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

    /*//////////////////////////////////////////////////////////////
                                 STATE
    //////////////////////////////////////////////////////////////*/

    INeoRegistry public immutable REGISTRY;
    address public immutable OWNER;
    uint64 public immutable STEP;
    uint32 public immutable MIN_INTERACTIONS;

    address public guard;
    mapping(bytes32 statement => bool used) public used;

    /*//////////////////////////////////////////////////////////////
                                 EVENTS
    //////////////////////////////////////////////////////////////*/

    event Beat(bytes32 indexed statement, uint32 interactions, uint64 expiry);
    event GuardSet(address guard);

    /*//////////////////////////////////////////////////////////////
                                 ERRORS
    //////////////////////////////////////////////////////////////*/

    error PulseRenewer__NotAllowed();
    error PulseRenewer__NotGuard();
    error PulseRenewer__StatementUsed();
    error PulseRenewer__Dead();
    error PulseRenewer__TooFarAhead();
    error PulseRenewer__TooFewInteractions();
    error PulseRenewer__BadSetting();

    /*//////////////////////////////////////////////////////////////
                               CONSTRUCTOR
    //////////////////////////////////////////////////////////////*/

    constructor(INeoRegistry registry_, address owner_, uint64 step_, uint32 minInteractions_) {
        if (step_ == 0 || step_ > MAX_AHEAD || minInteractions_ == 0) revert PulseRenewer__BadSetting();
        REGISTRY = registry_;
        OWNER = owner_;
        STEP = step_;
        MIN_INTERACTIONS = minInteractions_;
    }

    /*//////////////////////////////////////////////////////////////
                    USER-FACING STATE-CHANGING FUNCTIONS
    //////////////////////////////////////////////////////////////*/

    function setGuard(address guard_) external {
        if (msg.sender != OWNER) revert PulseRenewer__NotAllowed();
        guard = guard_;
        emit GuardSet(guard_);
    }

    /// @notice Anyone may submit a statement Guard signed. Each statement works once.
    function beat(bytes32 statement, uint32 interactions, bytes calldata signature) external {
        if (interactions < MIN_INTERACTIONS) revert PulseRenewer__TooFewInteractions();
        if (used[statement]) revert PulseRenewer__StatementUsed();
        address signer = _recover(digest(statement, interactions), signature);
        if (signer == address(0) || signer != guard) revert PulseRenewer__NotGuard();

        uint64 current = REGISTRY.getExpiry(ALIVE);
        if (current <= block.timestamp) revert PulseRenewer__Dead();
        uint64 next = current + STEP;
        if (next > block.timestamp + MAX_AHEAD) revert PulseRenewer__TooFarAhead();

        used[statement] = true;
        emit Beat(statement, interactions, next);
        REGISTRY.renew(ALIVE, next);
    }

    /*//////////////////////////////////////////////////////////////
                      USER-FACING READ-ONLY FUNCTIONS
    //////////////////////////////////////////////////////////////*/

    function domainSeparator() public view returns (bytes32) {
        return keccak256(abi.encode(DOMAIN_TYPEHASH, NAME_HASH, VERSION_HASH, block.chainid, address(this)));
    }

    /// @notice The EIP-712 hash Guard signs. Bound to this chain and this contract.
    function digest(bytes32 statement, uint32 interactions) public view returns (bytes32) {
        bytes32 structHash = keccak256(abi.encode(BEAT_TYPEHASH, statement, interactions));
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash));
    }

    /*//////////////////////////////////////////////////////////////
                    INTERNAL READ-ONLY FUNCTIONS
    //////////////////////////////////////////////////////////////*/

    function _recover(bytes32 hash, bytes calldata signature) private pure returns (address) {
        if (signature.length != 65) return address(0);
        bytes32 r = bytes32(signature[0:32]);
        bytes32 s = bytes32(signature[32:64]);
        uint8 v = uint8(signature[64]);
        if (uint256(s) > HALF_ORDER || (v != 27 && v != 28)) return address(0);
        return ecrecover(hash, v, r, s);
    }
}
