// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {NeoSpawner} from "src/NeoSpawner.sol";
import {INeoRegistry} from "src/interfaces/INeoRegistry.sol";
import {MockRegistry} from "test/mocks/MockRegistry.sol";

contract NeoSpawnerTest is Test {
    bytes32 internal constant PARENT_NODE = keccak256("neo.vyqno.eth");
    string internal constant JOB = "gathers token facts";
    string internal constant ENDPOINT = "https://neo.invalid/mcp";

    MockRegistry internal registry;
    NeoSpawner internal spawner;
    address internal owner = makeAddr("owner");
    address internal operator = makeAddr("operator");
    address internal agent = makeAddr("agent");

    function setUp() public {
        registry = new MockRegistry();
        spawner = new NeoSpawner(INeoRegistry(address(registry)), PARENT_NODE, owner);
        registry.grant(address(spawner));
        vm.prank(owner);
        spawner.setOperator(operator);
    }

    /*//////////////////////////////////////////////////////////////
                                 HELPERS
    //////////////////////////////////////////////////////////////*/

    function _spawn(string memory label, uint64 lifetime) internal {
        vm.prank(operator);
        spawner.spawn(label, JOB, ENDPOINT, agent, lifetime);
    }

    function _node(string memory label) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked(PARENT_NODE, keccak256(bytes(label))));
    }

    function _text(string memory label, string memory key) internal view returns (string memory) {
        return spawner.text(_node(label), key);
    }

    /// @dev What a valid label is, written independently of the contract.
    function _valid(bytes memory raw) internal pure returns (bool) {
        if (raw.length == 0 || raw.length > 32) return false;
        for (uint256 i; i < raw.length; ++i) {
            bytes1 c = raw[i];
            if (!((c >= "a" && c <= "z") || (c >= "0" && c <= "9") || c == "-")) return false;
        }
        bytes32 hash = keccak256(raw);
        return hash != keccak256("alive") && hash != keccak256("heir");
    }

    /*//////////////////////////////////////////////////////////////
                                  SPAWN
    //////////////////////////////////////////////////////////////*/

    function test_Spawn_PublishesRecordsAndBecomesItsOwnResolver() public {
        _spawn("scout", 1 hours);
        assertEq(_text("scout", "description"), JOB);
        assertEq(_text("scout", "agent-context"), JOB);
        assertEq(_text("scout", "agent-endpoint[mcp]"), ENDPOINT);
        assertEq(_text("scout", "parent"), "neo.vyqno.eth");
        assertEq(_text("scout", "unknown-key"), "");
        assertEq(registry.resolvers(uint256(keccak256("scout"))), address(spawner));
        assertEq(registry.getExpiry(uint256(keccak256("scout"))), block.timestamp + 1 hours);
        assertEq(spawner.liveCount(), 1);
    }

    function test_Spawn_EmitsEvent() public {
        vm.expectEmit(true, true, false, true);
        emit NeoSpawner.Spawned("scout", _node("scout"), agent, uint64(block.timestamp + 1 hours), JOB);
        _spawn("scout", 1 hours);
    }

    function testFuzz_Spawn_AcceptsALabelExactlyWhenItIsValid(string calldata label) public {
        vm.prank(operator);
        try spawner.spawn(label, JOB, ENDPOINT, agent, 1 hours) {
            assertTrue(_valid(bytes(label)), "accepted a bad label");
        } catch (bytes memory reason) {
            assertFalse(_valid(bytes(label)), "refused a good label");
            assertEq(bytes4(reason), NeoSpawner.NeoSpawner__BadLabel.selector);
        }
    }

    function testFuzz_Spawn_AcceptsALifetimeExactlyWhenItIsInRange(uint64 lifetime) public {
        vm.prank(operator);
        try spawner.spawn("scout", JOB, ENDPOINT, agent, lifetime) {
            assertTrue(lifetime > 0 && lifetime <= 1 days, "accepted a bad lifetime");
        } catch (bytes memory reason) {
            assertFalse(lifetime > 0 && lifetime <= 1 days, "refused a good lifetime");
            assertEq(bytes4(reason), NeoSpawner.NeoSpawner__BadLifetime.selector);
        }
    }

    function test_RevertWhen_LabelIsReserved() public {
        vm.startPrank(operator);
        vm.expectRevert(NeoSpawner.NeoSpawner__BadLabel.selector);
        spawner.spawn("alive", JOB, ENDPOINT, agent, 1 hours);
        vm.expectRevert(NeoSpawner.NeoSpawner__BadLabel.selector);
        spawner.spawn("heir", JOB, ENDPOINT, agent, 1 hours);
        vm.stopPrank();
    }

    function test_RevertWhen_AgentIsZero() public {
        vm.prank(operator);
        vm.expectRevert(NeoSpawner.NeoSpawner__BadAgent.selector);
        spawner.spawn("scout", JOB, ENDPOINT, address(0), 1 hours);
    }

    function test_RevertWhen_TextIsTooLong() public {
        vm.startPrank(operator);
        vm.expectRevert(NeoSpawner.NeoSpawner__TextTooLong.selector);
        spawner.spawn("scout", new string(281), ENDPOINT, agent, 1 hours);
        vm.expectRevert(NeoSpawner.NeoSpawner__TextTooLong.selector);
        spawner.spawn("scout", JOB, new string(201), agent, 1 hours);
        vm.stopPrank();
    }

    function testFuzz_RevertWhen_CallerIsNeitherOwnerNorOperator(address caller) public {
        vm.assume(caller != owner && caller != operator);
        vm.prank(caller);
        vm.expectRevert(NeoSpawner.NeoSpawner__NotAllowed.selector);
        spawner.spawn("scout", JOB, ENDPOINT, agent, 1 hours);
    }

    function test_OwnerCanSpawnToo() public {
        vm.prank(owner);
        spawner.spawn("scout", JOB, ENDPOINT, agent, 1 hours);
        assertEq(spawner.liveCount(), 1);
    }

    function test_RevertWhen_LabelIsStillLive() public {
        _spawn("scout", 1 hours);
        vm.prank(operator);
        vm.expectRevert(MockRegistry.MockRegistry__AlreadyRegistered.selector);
        spawner.spawn("scout", JOB, ENDPOINT, agent, 1 hours);
    }

    /*//////////////////////////////////////////////////////////////
                                  FLEET
    //////////////////////////////////////////////////////////////*/

    function test_RevertWhen_FourthWorkerIsSpawned() public {
        _spawn("scout", 1 hours);
        _spawn("auditor", 1 hours);
        _spawn("trader", 2 hours);
        vm.prank(operator);
        vm.expectRevert(NeoSpawner.NeoSpawner__FleetFull.selector);
        spawner.spawn("extra", JOB, ENDPOINT, agent, 1 hours);
        assertEq(spawner.liveCount(), 3);
    }

    function test_ExpiryFreesASlotAndSilencesTheRecords() public {
        _spawn("scout", 1 hours);
        skip(1 hours);
        assertEq(spawner.liveCount(), 0);
        assertEq(_text("scout", "description"), "");
        _spawn("scout", 1 hours);
        assertEq(_text("scout", "description"), JOB);
    }

    function test_AWorkerThatExpiredLeavesRoomForAnother() public {
        _spawn("scout", 1 hours);
        _spawn("auditor", 3 hours);
        _spawn("trader", 3 hours);
        skip(1 hours);
        _spawn("fourth", 1 hours);
        assertEq(spawner.liveCount(), 3);
    }

    function test_Retire_RemovesTheNameAndFreesTheSlot() public {
        _spawn("scout", 1 hours);
        vm.prank(operator);
        spawner.retire("scout");
        assertEq(spawner.liveCount(), 0);
        assertEq(_text("scout", "description"), "");
        assertEq(registry.resolvers(uint256(keccak256("scout"))), address(0));
    }

    function test_RevertWhen_RetiringAWorkerThatIsNotLive() public {
        vm.prank(operator);
        vm.expectRevert(NeoSpawner.NeoSpawner__UnknownWorker.selector);
        spawner.retire("ghost");
        _spawn("scout", 1 hours);
        skip(1 hours);
        vm.prank(operator);
        vm.expectRevert(NeoSpawner.NeoSpawner__UnknownWorker.selector);
        spawner.retire("scout");
    }

    function testFuzz_RevertWhen_StrangerRetires(address caller) public {
        vm.assume(caller != owner && caller != operator);
        _spawn("scout", 1 hours);
        vm.prank(caller);
        vm.expectRevert(NeoSpawner.NeoSpawner__NotAllowed.selector);
        spawner.retire("scout");
    }

    /*//////////////////////////////////////////////////////////////
                                  PULSE
    //////////////////////////////////////////////////////////////*/

    function test_NoSpawnWithoutAPulseOnceItIsRequired() public {
        vm.prank(owner);
        spawner.setPulseRequired(true);
        vm.prank(operator);
        vm.expectRevert(NeoSpawner.NeoSpawner__NoPulse.selector);
        spawner.spawn("scout", JOB, ENDPOINT, agent, 1 hours);

        registry.grant(owner);
        vm.prank(owner);
        registry.register("alive", owner, address(0), address(0), 0, uint64(block.timestamp + 1 hours));
        _spawn("scout", 1 hours);

        skip(1 hours);
        vm.prank(operator);
        vm.expectRevert(NeoSpawner.NeoSpawner__NoPulse.selector);
        spawner.spawn("auditor", JOB, ENDPOINT, agent, 1 hours);
    }

    function testFuzz_RevertWhen_NonOwnerChangesSettings(address caller) public {
        vm.assume(caller != owner);
        vm.startPrank(caller);
        vm.expectRevert(NeoSpawner.NeoSpawner__NotAllowed.selector);
        spawner.setOperator(caller);
        vm.expectRevert(NeoSpawner.NeoSpawner__NotAllowed.selector);
        spawner.setPulseRequired(true);
        vm.stopPrank();
    }

    /*//////////////////////////////////////////////////////////////
                       WHAT A WORKER MAY CHANGE
    //////////////////////////////////////////////////////////////*/

    function test_WorkerWritesItsOwnStatusAndNothingElseMoves() public {
        _spawn("scout", 1 hours);
        vm.prank(agent);
        spawner.setStatus("scout", "checking 0.0.5");
        assertEq(_text("scout", "status"), "checking 0.0.5");
        assertEq(_text("scout", "description"), JOB);
        assertEq(_text("scout", "agent-endpoint[mcp]"), ENDPOINT);
    }

    function testFuzz_RevertWhen_SomeoneElseWritesAStatus(address caller) public {
        vm.assume(caller != agent);
        _spawn("scout", 1 hours);
        vm.prank(caller);
        vm.expectRevert(NeoSpawner.NeoSpawner__NotAllowed.selector);
        spawner.setStatus("scout", "hijacked");
    }

    function test_RevertWhen_TheOperatorWritesAWorkersStatus() public {
        _spawn("scout", 1 hours);
        vm.prank(operator);
        vm.expectRevert(NeoSpawner.NeoSpawner__NotAllowed.selector);
        spawner.setStatus("scout", "not mine");
    }

    function test_RevertWhen_StatusIsTooLongOrWorkerIsGone() public {
        _spawn("scout", 1 hours);
        vm.startPrank(agent);
        vm.expectRevert(NeoSpawner.NeoSpawner__TextTooLong.selector);
        spawner.setStatus("scout", new string(161));
        skip(1 hours);
        vm.expectRevert(NeoSpawner.NeoSpawner__UnknownWorker.selector);
        spawner.setStatus("scout", "late");
        vm.stopPrank();
    }

    function test_AFreshWorkerStartsWithAnEmptyStatus() public {
        _spawn("scout", 1 hours);
        vm.prank(agent);
        spawner.setStatus("scout", "old news");
        skip(1 hours);
        _spawn("scout", 1 hours);
        assertEq(_text("scout", "status"), "");
    }

    /*//////////////////////////////////////////////////////////////
                              ADDRESS RECORD
    //////////////////////////////////////////////////////////////*/

    function test_WorkerResolvesToItsOwnAddressWhileItLives() public {
        _spawn("scout", 1 hours);
        assertEq(spawner.addr(_node("scout")), agent);
        assertEq(spawner.addr(_node("scout"), 60), abi.encodePacked(agent));
        assertEq(spawner.addr(_node("scout"), 0).length, 0);
        skip(1 hours);
        assertEq(spawner.addr(_node("scout")), address(0));
        assertEq(spawner.addr(_node("scout"), 60).length, 0);
    }

    function test_SupportsTheResolverInterfaces() public view {
        assertTrue(spawner.supportsInterface(0x01ffc9a7));
        assertTrue(spawner.supportsInterface(0x59d1d43c));
        assertTrue(spawner.supportsInterface(0x3b3b57de));
        assertTrue(spawner.supportsInterface(0xf1cb7e06));
        assertFalse(spawner.supportsInterface(0xffffffff));
    }
}
