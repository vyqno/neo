// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

import {INeoRegistry} from "src/interfaces/INeoRegistry.sol";

/**
 * @title NeoSpawner
 * @notice Lets Neo create short-lived worker names under `neo.vyqno.eth`, within fixed limits.
 *         It needs the registrar and unregister roles on Neo's registry. It is also the resolver
 *         for every name it creates, so a worker shares no resolver permission with anyone.
 * @dev    What a worker may change is decided here, in code: its own `status` text record, and
 *         nothing else. It can never touch Neo's records, which live on a different resolver.
 *         The owner is an EOA, which is acceptable on a testnet only. On mainnet it must be a multisig.
 * @custom:security-contact https://github.com/vyqno/neo
 */
contract NeoSpawner {
    /*//////////////////////////////////////////////////////////////
                                 TYPES
    //////////////////////////////////////////////////////////////*/

    struct Worker {
        bytes32 node;
        uint64 expiry;
        address agent;
        string job;
        string endpoint;
        string status;
    }

    /*//////////////////////////////////////////////////////////////
                                CONSTANTS
    //////////////////////////////////////////////////////////////*/

    uint256 public constant MAX_LIVE = 3;
    uint64 public constant MAX_LIFETIME = 1 days;
    uint256 public constant MAX_LABEL = 32;
    uint256 public constant MAX_JOB = 280;
    uint256 public constant MAX_ENDPOINT = 200;
    uint256 public constant MAX_STATUS = 160;

    bytes4 private constant ERC165_ID = 0x01ffc9a7;
    bytes4 private constant TEXT_ID = 0x59d1d43c;
    bytes4 private constant ADDR_ID = 0x3b3b57de;
    bytes4 private constant ADDR_MULTICOIN_ID = 0xf1cb7e06;
    uint256 private constant ETH_COIN_TYPE = 60;
    bytes32 private constant ALIVE_LABEL = keccak256("alive");
    bytes32 private constant HEIR_LABEL = keccak256("heir");

    /*//////////////////////////////////////////////////////////////
                                 STATE
    //////////////////////////////////////////////////////////////*/

    INeoRegistry public immutable REGISTRY;
    bytes32 public immutable PARENT_NODE;
    address public immutable OWNER;

    address public operator;
    bool public pulseRequired;

    Worker[MAX_LIVE] private slots;

    /*//////////////////////////////////////////////////////////////
                                 EVENTS
    //////////////////////////////////////////////////////////////*/

    event Spawned(string label, bytes32 indexed node, address indexed agent, uint64 expiry, string job);
    event Retired(string label, bytes32 indexed node);
    event StatusSet(bytes32 indexed node, string status);
    event OperatorSet(address operator);
    event PulseRequiredSet(bool required);

    /*//////////////////////////////////////////////////////////////
                                 ERRORS
    //////////////////////////////////////////////////////////////*/

    error NeoSpawner__NotAllowed();
    error NeoSpawner__FleetFull();
    error NeoSpawner__BadLifetime();
    error NeoSpawner__BadLabel();
    error NeoSpawner__BadAgent();
    error NeoSpawner__TextTooLong();
    error NeoSpawner__NoPulse();
    error NeoSpawner__UnknownWorker();

    /*//////////////////////////////////////////////////////////////
                               MODIFIERS
    //////////////////////////////////////////////////////////////*/

    modifier onlyOwner() {
        if (msg.sender != OWNER) revert NeoSpawner__NotAllowed();
        _;
    }

    modifier onlyBoss() {
        if (msg.sender != OWNER && msg.sender != operator) revert NeoSpawner__NotAllowed();
        _;
    }

    /*//////////////////////////////////////////////////////////////
                               CONSTRUCTOR
    //////////////////////////////////////////////////////////////*/

    constructor(INeoRegistry registry_, bytes32 parentNode_, address owner_) {
        REGISTRY = registry_;
        PARENT_NODE = parentNode_;
        OWNER = owner_;
    }

    /*//////////////////////////////////////////////////////////////
                    USER-FACING STATE-CHANGING FUNCTIONS
    //////////////////////////////////////////////////////////////*/

    function setOperator(address operator_) external onlyOwner {
        operator = operator_;
        emit OperatorSet(operator_);
    }

    /// @notice Once on, spawning needs a live `alive` name in the same registry.
    function setPulseRequired(bool required) external onlyOwner {
        pulseRequired = required;
        emit PulseRequiredSet(required);
    }

    /// @param agent The only address that may later change this worker's `status` record.
    function spawn(
        string calldata label,
        string calldata job,
        string calldata endpoint,
        address agent,
        uint64 lifetime
    ) external onlyBoss {
        _checkLabel(label);
        if (lifetime == 0 || lifetime > MAX_LIFETIME) revert NeoSpawner__BadLifetime();
        if (agent == address(0)) revert NeoSpawner__BadAgent();
        if (bytes(job).length > MAX_JOB || bytes(endpoint).length > MAX_ENDPOINT) revert NeoSpawner__TextTooLong();
        if (pulseRequired && REGISTRY.getExpiry(uint256(ALIVE_LABEL)) <= block.timestamp) revert NeoSpawner__NoPulse();

        bytes32 node = _node(label);
        uint64 expiry = uint64(block.timestamp) + lifetime;
        slots[_freeSlot()] = Worker(node, expiry, agent, job, endpoint, "");
        emit Spawned(label, node, agent, expiry, job);
        // The registry rejects a label that is still registered.
        REGISTRY.register(label, OWNER, address(0), address(this), 0, expiry);
    }

    function retire(string calldata label) external onlyBoss {
        bytes32 node = _node(label);
        uint256 index = _liveSlot(node);
        if (index == MAX_LIVE) revert NeoSpawner__UnknownWorker();
        delete slots[index];
        emit Retired(label, node);
        REGISTRY.unregister(uint256(keccak256(bytes(label))));
    }

    /// @notice A live worker's own address writes what it is doing. This is the only record it may change.
    function setStatus(string calldata label, string calldata status) external {
        if (bytes(status).length > MAX_STATUS) revert NeoSpawner__TextTooLong();
        bytes32 node = _node(label);
        uint256 index = _liveSlot(node);
        if (index == MAX_LIVE) revert NeoSpawner__UnknownWorker();
        if (slots[index].agent != msg.sender) revert NeoSpawner__NotAllowed();
        slots[index].status = status;
        emit StatusSet(node, status);
    }

    /*//////////////////////////////////////////////////////////////
                      USER-FACING READ-ONLY FUNCTIONS
    //////////////////////////////////////////////////////////////*/

    function liveCount() external view returns (uint256 count) {
        for (uint256 i; i < MAX_LIVE; ++i) {
            if (slots[i].expiry > block.timestamp) ++count;
        }
    }

    /// @notice ENS text records for live workers. Empty for anything else.
    function text(bytes32 node, string calldata key) external view returns (string memory value) {
        uint256 index = _liveSlot(node);
        if (index == MAX_LIVE) return "";
        Worker storage worker = slots[index];
        bytes32 wanted = keccak256(bytes(key));
        if (wanted == keccak256("description") || wanted == keccak256("agent-context")) return worker.job;
        if (wanted == keccak256("agent-endpoint[mcp]")) return worker.endpoint;
        if (wanted == keccak256("status")) return worker.status;
        if (wanted == keccak256("parent")) return "neo.vyqno.eth";
        return "";
    }

    /// @notice The worker's own address, while it lives.
    function addr(bytes32 node) external view returns (address agent) {
        uint256 index = _liveSlot(node);
        if (index != MAX_LIVE) agent = slots[index].agent;
    }

    /// @notice ENSIP-9 form of `addr`. Only the Ethereum coin type has an answer.
    function addr(bytes32 node, uint256 coinType) external view returns (bytes memory value) {
        uint256 index = _liveSlot(node);
        if (index != MAX_LIVE && coinType == ETH_COIN_TYPE) value = abi.encodePacked(slots[index].agent);
    }

    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == ERC165_ID || id == TEXT_ID || id == ADDR_ID || id == ADDR_MULTICOIN_ID;
    }

    /*//////////////////////////////////////////////////////////////
                    INTERNAL READ-ONLY FUNCTIONS
    //////////////////////////////////////////////////////////////*/

    function _node(string calldata label) private view returns (bytes32) {
        return keccak256(abi.encodePacked(PARENT_NODE, keccak256(bytes(label))));
    }

    /// @return The slot of a live worker with this node, or MAX_LIVE when there is none.
    function _liveSlot(bytes32 node) private view returns (uint256) {
        for (uint256 i; i < MAX_LIVE; ++i) {
            if (slots[i].node == node && slots[i].expiry > block.timestamp) return i;
        }
        return MAX_LIVE;
    }

    function _freeSlot() private view returns (uint256) {
        for (uint256 i; i < MAX_LIVE; ++i) {
            if (slots[i].expiry <= block.timestamp) return i;
        }
        revert NeoSpawner__FleetFull();
    }

    /// @dev Lowercase letters, digits and hyphens. `alive` and `heir` are kept for the owner.
    function _checkLabel(string calldata label) private pure {
        bytes calldata raw = bytes(label);
        if (raw.length == 0 || raw.length > MAX_LABEL) revert NeoSpawner__BadLabel();
        for (uint256 i; i < raw.length; ++i) {
            bytes1 c = raw[i];
            bool ok = (c >= "a" && c <= "z") || (c >= "0" && c <= "9") || c == "-";
            if (!ok) revert NeoSpawner__BadLabel();
        }
        bytes32 hash = keccak256(raw);
        if (hash == ALIVE_LABEL || hash == HEIR_LABEL) revert NeoSpawner__BadLabel();
    }
}
