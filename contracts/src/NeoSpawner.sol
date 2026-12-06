// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice The parts of an ENSv2 PermissionedRegistry that the spawner uses.
interface IRegistry {
    function register(
        string calldata label,
        address owner,
        address subregistry,
        address resolver,
        uint256 roleBitmap,
        uint64 expiry
    ) external returns (uint256 tokenId);
    function unregister(uint256 anyId) external;
    function getExpiry(uint256 anyId) external view returns (uint64);
}

/// @title NeoSpawner
/// @notice Lets Neo create short-lived worker names under its own name, within fixed limits.
///         It needs the registrar and unregister roles on Neo's registry. It is also the resolver
///         for the names it creates, so workers share no resolver permissions with anyone.
contract NeoSpawner {
    uint256 public constant MAX_LIVE = 3;
    uint64 public constant MAX_LIFETIME = 1 days;
    uint256 private constant MAX_LABEL = 32;
    bytes4 private constant ERC165_ID = 0x01ffc9a7;
    bytes4 private constant TEXT_ID = 0x59d1d43c;

    struct Worker {
        bytes32 node;
        uint64 expiry;
        string job;
        string endpoint;
    }

    IRegistry public immutable registry;
    bytes32 public immutable parentNode;
    address public immutable owner;
    address public operator;
    bool public pulseRequired;

    Worker[MAX_LIVE] private slots;

    event Spawned(string label, bytes32 indexed node, uint64 expiry, string job);
    event Retired(string label, bytes32 indexed node);
    event OperatorSet(address operator);
    event PulseRequiredSet(bool required);

    error NotAllowed();
    error FleetFull();
    error BadLifetime();
    error BadLabel();
    error NoPulse();
    error UnknownWorker();

    constructor(IRegistry registry_, bytes32 parentNode_, address owner_) {
        registry = registry_;
        parentNode = parentNode_;
        owner = owner_;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotAllowed();
        _;
    }

    modifier onlyBoss() {
        if (msg.sender != owner && msg.sender != operator) revert NotAllowed();
        _;
    }

    function setOperator(address operator_) external onlyOwner {
        operator = operator_;
        emit OperatorSet(operator_);
    }

    /// @notice Once on, spawning needs a live `alive` name in the same registry.
    function setPulseRequired(bool required) external onlyOwner {
        pulseRequired = required;
        emit PulseRequiredSet(required);
    }

    function spawn(string calldata label, string calldata job, string calldata endpoint, uint64 lifetime)
        external
        onlyBoss
    {
        _checkLabel(label);
        if (lifetime == 0 || lifetime > MAX_LIFETIME) revert BadLifetime();
        if (pulseRequired && registry.getExpiry(uint256(keccak256("alive"))) <= block.timestamp) revert NoPulse();

        bytes32 node = _node(label);
        uint64 expiry = uint64(block.timestamp) + lifetime;
        slots[_freeSlot()] = Worker(node, expiry, job, endpoint);
        emit Spawned(label, node, expiry, job);
        // The registry rejects a label that is still registered.
        registry.register(label, owner, address(0), address(this), 0, expiry);
    }

    function retire(string calldata label) external onlyBoss {
        bytes32 node = _node(label);
        uint256 index = _liveSlot(node);
        if (index == MAX_LIVE) revert UnknownWorker();
        delete slots[index];
        emit Retired(label, node);
        registry.unregister(uint256(keccak256(bytes(label))));
    }

    function liveCount() external view returns (uint256 count) {
        for (uint256 i = 0; i < MAX_LIVE; i++) {
            if (slots[i].expiry > block.timestamp) count++;
        }
    }

    /// @notice ENS text records for live workers. Empty for anything else.
    function text(bytes32 node, string calldata key) external view returns (string memory) {
        uint256 index = _liveSlot(node);
        if (index == MAX_LIVE) return "";
        Worker storage worker = slots[index];
        bytes32 wanted = keccak256(bytes(key));
        if (wanted == keccak256("description") || wanted == keccak256("agent-context")) return worker.job;
        if (wanted == keccak256("agent-endpoint[mcp]")) return worker.endpoint;
        if (wanted == keccak256("parent")) return "neo.vyqno.eth";
        return "";
    }

    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == ERC165_ID || id == TEXT_ID;
    }

    function _node(string calldata label) private view returns (bytes32) {
        return keccak256(abi.encodePacked(parentNode, keccak256(bytes(label))));
    }

    function _liveSlot(bytes32 node) private view returns (uint256) {
        for (uint256 i = 0; i < MAX_LIVE; i++) {
            if (slots[i].node == node && slots[i].expiry > block.timestamp) return i;
        }
        return MAX_LIVE;
    }

    function _freeSlot() private view returns (uint256) {
        for (uint256 i = 0; i < MAX_LIVE; i++) {
            if (slots[i].expiry <= block.timestamp) return i;
        }
        revert FleetFull();
    }

    /// @dev Lowercase letters, digits and hyphens. `alive` and `heir` are kept for the owner.
    function _checkLabel(string calldata label) private pure {
        bytes calldata raw = bytes(label);
        if (raw.length == 0 || raw.length > MAX_LABEL) revert BadLabel();
        for (uint256 i = 0; i < raw.length; i++) {
            bytes1 c = raw[i];
            bool ok = (c >= "a" && c <= "z") || (c >= "0" && c <= "9") || c == "-";
            if (!ok) revert BadLabel();
        }
        bytes32 hash = keccak256(raw);
        if (hash == keccak256("alive") || hash == keccak256("heir")) revert BadLabel();
    }
}
