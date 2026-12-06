// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {NeoSpawner, IRegistry} from "../src/NeoSpawner.sol";

// Fork tests against the live ENSv2 contracts on Sepolia. Nothing is broadcast.
// Run: forge test --fork-url <sepolia rpc>

interface Vm {
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function warp(uint256) external;
    function expectRevert() external;
    function expectRevert(bytes4) external;
}

interface ILiveRegistry {
    function grantRootRoles(uint256 roleBitmap, address account) external returns (bool);
    function getResolver(string calldata label) external view returns (address);
    function register(string calldata, address, address, address, uint256, uint64) external returns (uint256);
}

interface IUniversalResolver {
    function resolve(bytes calldata name, bytes calldata data) external view returns (bytes memory, address);
}

interface ITextResolver {
    function text(bytes32 node, string calldata key) external view returns (string memory);
}

contract NeoSpawnerTest {
    Vm constant vm = Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    address constant OWNER = 0xc4b02aE9603D3d9CD5653760dbdF337F6c552c0A;
    address constant REGISTRY = 0xAf6e4c526e8eDB8Aa522548D9c7b69EDBb187e8A; // registry under neo.vyqno.eth
    address constant UNIVERSAL = 0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe;
    bytes32 constant PARENT_NODE = 0x75409418e5368d68090d224287775fdd742ea193a8671b1d6d182c082cfe9954;
    uint256 constant ROLES = (1 << 0) | (1 << 12); // registrar and unregister
    address constant OPERATOR = address(0xBEEF);
    address constant STRANGER = address(0xBAD);

    NeoSpawner spawner;

    function setUp() public {
        spawner = new NeoSpawner(IRegistry(REGISTRY), PARENT_NODE, OWNER);
        vm.startPrank(OWNER);
        ILiveRegistry(REGISTRY).grantRootRoles(ROLES, address(spawner));
        spawner.setOperator(OPERATOR);
        vm.stopPrank();
    }

    function _spawn(string memory label, uint64 lifetime) internal {
        vm.prank(OPERATOR);
        spawner.spawn(label, "gathers facts", "https://example.invalid/mcp", lifetime);
    }

    function _node(string memory label) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked(PARENT_NODE, keccak256(bytes(label))));
    }

    function _eq(string memory a, string memory b) internal pure {
        require(keccak256(bytes(a)) == keccak256(bytes(b)), string.concat("got: ", a));
    }

    // dns-encoded <label>.neo.vyqno.eth
    function _dns(string memory label) internal pure returns (bytes memory) {
        return abi.encodePacked(uint8(bytes(label).length), label, "\x03neo\x05vyqno\x03eth\x00");
    }

    function test_workerResolvesThroughUniversalResolver() public {
        _spawn("scout", 1 hours);
        (bytes memory result,) = IUniversalResolver(UNIVERSAL).resolve(
            _dns("scout"), abi.encodeCall(ITextResolver.text, (_node("scout"), "description"))
        );
        _eq(abi.decode(result, (string)), "gathers facts");
        _eq(spawner.text(_node("scout"), "agent-endpoint[mcp]"), "https://example.invalid/mcp");
        _eq(spawner.text(_node("scout"), "parent"), "neo.vyqno.eth");
        require(ILiveRegistry(REGISTRY).getResolver("scout") == address(spawner), "resolver");
    }

    function test_strangerCannotSpawnOrRetire() public {
        vm.prank(STRANGER);
        vm.expectRevert(NeoSpawner.NotAllowed.selector);
        spawner.spawn("scout", "x", "", 1 hours);
        _spawn("scout", 1 hours);
        vm.prank(STRANGER);
        vm.expectRevert(NeoSpawner.NotAllowed.selector);
        spawner.retire("scout");
    }

    function test_onlyOwnerSetsOperator() public {
        vm.prank(OPERATOR);
        vm.expectRevert(NeoSpawner.NotAllowed.selector);
        spawner.setOperator(STRANGER);
    }

    function test_fourthLiveWorkerIsRejected() public {
        _spawn("scout", 1 hours);
        _spawn("auditor", 1 hours);
        _spawn("trader", 2 hours);
        vm.prank(OPERATOR);
        vm.expectRevert(NeoSpawner.FleetFull.selector);
        spawner.spawn("extra", "x", "", 1 hours);
        require(spawner.liveCount() == 3, "count");
    }

    function test_lifetimeLimit() public {
        vm.prank(OPERATOR);
        vm.expectRevert(NeoSpawner.BadLifetime.selector);
        spawner.spawn("scout", "x", "", 1 days + 1);
        vm.prank(OPERATOR);
        vm.expectRevert(NeoSpawner.BadLifetime.selector);
        spawner.spawn("scout", "x", "", 0);
    }

    function test_badAndReservedLabels() public {
        string[4] memory bad = ["alive", "Scout", "a.b", ""];
        for (uint256 i = 0; i < bad.length; i++) {
            vm.prank(OPERATOR);
            vm.expectRevert(NeoSpawner.BadLabel.selector);
            spawner.spawn(bad[i], "x", "", 1 hours);
        }
    }

    function test_expiryFreesSlotAndSilencesRecords() public {
        _spawn("scout", 1 hours);
        vm.warp(block.timestamp + 1 hours + 1);
        require(spawner.liveCount() == 0, "count");
        _eq(spawner.text(_node("scout"), "description"), "");
        require(ILiveRegistry(REGISTRY).getResolver("scout") == address(0), "still resolves");
        _spawn("scout", 1 hours);
        _eq(spawner.text(_node("scout"), "description"), "gathers facts");
    }

    function test_retireRemovesNameAndFreesSlot() public {
        _spawn("scout", 1 hours);
        vm.prank(OPERATOR);
        spawner.retire("scout");
        require(spawner.liveCount() == 0, "count");
        require(ILiveRegistry(REGISTRY).getResolver("scout") == address(0), "still resolves");
        _eq(spawner.text(_node("scout"), "description"), "");
    }

    function test_noSpawnWithoutPulseOnceRequired() public {
        vm.prank(OWNER);
        spawner.setPulseRequired(true);
        vm.prank(OPERATOR);
        vm.expectRevert(NeoSpawner.NoPulse.selector);
        spawner.spawn("scout", "x", "", 1 hours);

        vm.prank(OWNER);
        ILiveRegistry(REGISTRY).register("alive", OWNER, address(0), address(0), 0, uint64(block.timestamp + 1 hours));
        _spawn("scout", 1 hours);

        vm.warp(block.timestamp + 1 hours + 1);
        vm.prank(OPERATOR);
        vm.expectRevert(NeoSpawner.NoPulse.selector);
        spawner.spawn("auditor", "x", "", 1 hours);
    }

    function test_operatorCannotRegisterDirectly() public {
        vm.prank(OPERATOR);
        vm.expectRevert();
        ILiveRegistry(REGISTRY).register("sneaky", OPERATOR, address(0), address(0), 0, uint64(block.timestamp + 1 days));
    }
}
