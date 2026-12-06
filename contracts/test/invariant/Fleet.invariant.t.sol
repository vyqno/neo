// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {NeoSpawner} from "src/NeoSpawner.sol";
import {PulseRenewer} from "src/PulseRenewer.sol";
import {INeoRegistry} from "src/interfaces/INeoRegistry.sol";
import {MockRegistry} from "test/mocks/MockRegistry.sol";

/// @dev Random sequences of spawns, retirements, status writes, beats and the passing of time.
contract Handler is Test {
    uint256 internal constant ALIVE = uint256(keccak256("alive"));
    uint256 internal constant GUARD_KEY = 0xA11CE; // throwaway test value
    string[6] internal labels = ["a", "b", "c", "d", "e", "f"];

    NeoSpawner public spawner;
    PulseRenewer public renewer;
    MockRegistry public registry;
    address public operator;
    address public agent;
    uint256 public beats;
    uint256 public statementCounter;
    bool public revivedByBeat;

    constructor(NeoSpawner spawner_, PulseRenewer renewer_, MockRegistry registry_, address operator_, address agent_) {
        spawner = spawner_;
        renewer = renewer_;
        registry = registry_;
        operator = operator_;
        agent = agent_;
    }

    function spawn(uint256 pick, uint64 lifetime) external {
        lifetime = uint64(bound(lifetime, 1, 1 days));
        vm.prank(operator);
        try spawner.spawn(labels[pick % labels.length], "job", "https://x.invalid", agent, lifetime) {} catch {}
    }

    function retire(uint256 pick) external {
        vm.prank(operator);
        try spawner.retire(labels[pick % labels.length]) {} catch {}
    }

    function setStatus(uint256 pick, address caller) external {
        vm.prank(caller);
        try spawner.setStatus(labels[pick % labels.length], "doing things") {} catch {}
    }

    function beat(uint32 interactions) external {
        bytes32 statement = keccak256(abi.encode(++statementCounter));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(GUARD_KEY, renewer.digest(statement, interactions));
        bool deadBefore = registry.getExpiry(ALIVE) <= block.timestamp;
        try renewer.beat(statement, interactions, abi.encodePacked(r, s, v)) {
            ++beats;
            if (deadBefore) revivedByBeat = true;
        } catch {}
    }

    function wait(uint32 seconds_) external {
        skip(bound(seconds_, 0, 6 hours));
    }

    function labelAt(uint256 i) external view returns (string memory) {
        return labels[i];
    }

    function labelCount() external view returns (uint256) {
        return labels.length;
    }
}

contract FleetInvariantTest is Test {
    bytes32 internal constant PARENT_NODE = keccak256("neo.vyqno.eth");
    uint256 internal constant ALIVE = uint256(keccak256("alive"));

    MockRegistry internal registry;
    NeoSpawner internal spawner;
    PulseRenewer internal renewer;
    Handler internal handler;

    function setUp() public {
        address owner = makeAddr("owner");
        address operator = makeAddr("operator");
        address agent = makeAddr("agent");
        registry = new MockRegistry();
        spawner = new NeoSpawner(INeoRegistry(address(registry)), PARENT_NODE, owner);
        renewer = new PulseRenewer(INeoRegistry(address(registry)), owner, 1 hours, 3);
        registry.grant(address(spawner));
        registry.grant(address(renewer));
        registry.grant(owner);

        vm.startPrank(owner);
        spawner.setOperator(operator);
        spawner.setPulseRequired(true);
        registry.register("alive", owner, address(0), address(0), 0, uint64(block.timestamp + 1 hours));
        renewer.setGuard(vm.addr(0xA11CE));
        vm.stopPrank();

        handler = new Handler(spawner, renewer, registry, operator, agent);
        targetContract(address(handler));
    }

    /// @dev No more than three workers are ever alive.
    function invariant_NeverMoreThanThreeLiveWorkers() public view {
        assertLe(spawner.liveCount(), spawner.MAX_LIVE());
    }

    /// @dev Every live worker is one the handler knows, and each lives for at most a day from now.
    function invariant_EveryLiveWorkerIsKnownAndShortLived() public view {
        uint256 live;
        for (uint256 i; i < handler.labelCount(); ++i) {
            string memory label = handler.labelAt(i);
            bytes32 node = keccak256(abi.encodePacked(PARENT_NODE, keccak256(bytes(label))));
            if (bytes(spawner.text(node, "description")).length == 0) continue;
            ++live;
            uint64 expiry = registry.getExpiry(uint256(keccak256(bytes(label))));
            assertGt(expiry, block.timestamp, "a live worker has an expired name");
            assertLe(expiry, block.timestamp + spawner.MAX_LIFETIME(), "a worker outlives a day");
        }
        assertEq(live, spawner.liveCount(), "a live worker is hiding");
    }

    /// @dev The pulse never runs more than a day ahead, however many statements arrive.
    function invariant_ThePulseNeverRunsMoreThanADayAhead() public view {
        assertLe(registry.getExpiry(ALIVE), block.timestamp + renewer.MAX_AHEAD());
    }

    /// @dev Once the pulse has run out, only the owner can bring it back: beats never do.
    function invariant_BeatsNeverReviveADeadPulse() public view {
        assertFalse(handler.revivedByBeat());
    }
}
