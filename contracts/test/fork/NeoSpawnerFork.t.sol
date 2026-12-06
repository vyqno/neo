// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {NeoSpawner} from "src/NeoSpawner.sol";
import {INeoRegistry} from "src/interfaces/INeoRegistry.sol";

// Fork tests against the live ENSv2 contracts on Sepolia. Nothing is broadcast.
// Run: FOUNDRY_PROFILE=fork forge test --fork-url <sepolia rpc>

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

contract NeoSpawnerForkTest is Test {
    address internal constant OWNER = 0xc4b02aE9603D3d9CD5653760dbdF337F6c552c0A;
    address internal constant REGISTRY = 0xAf6e4c526e8eDB8Aa522548D9c7b69EDBb187e8A; // registry under neo.vyqno.eth
    address internal constant UNIVERSAL = 0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe;
    bytes32 internal constant PARENT_NODE = 0x75409418e5368d68090d224287775fdd742ea193a8671b1d6d182c082cfe9954;
    uint256 internal constant ROLES = (1 << 0) | (1 << 12); // registrar and unregister

    address internal operator = makeAddr("operator");
    address internal agent = makeAddr("agent");
    NeoSpawner internal spawner;

    function setUp() public {
        spawner = new NeoSpawner(INeoRegistry(REGISTRY), PARENT_NODE, OWNER);
        vm.startPrank(OWNER);
        ILiveRegistry(REGISTRY).grantRootRoles(ROLES, address(spawner));
        spawner.setOperator(operator);
        vm.stopPrank();
    }

    function _node(string memory label) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked(PARENT_NODE, keccak256(bytes(label))));
    }

    // dns-encoded <label>.neo.vyqno.eth
    function _dns(string memory label) internal pure returns (bytes memory) {
        return abi.encodePacked(uint8(bytes(label).length), label, "\x03neo\x05vyqno\x03eth\x00");
    }

    function test_WorkerResolvesThroughTheUniversalResolver() public {
        vm.prank(operator);
        spawner.spawn("scout", "gathers facts", "https://example.invalid/mcp", agent, 1 hours);
        (bytes memory result,) = IUniversalResolver(UNIVERSAL).resolve(
            _dns("scout"), abi.encodeCall(ITextResolver.text, (_node("scout"), "description"))
        );
        assertEq(abi.decode(result, (string)), "gathers facts");
        assertEq(ILiveRegistry(REGISTRY).getResolver("scout"), address(spawner));
    }

    function test_TheWorkerWritesItsStatusAndTheUniversalResolverShowsIt() public {
        vm.prank(operator);
        spawner.spawn("scout", "gathers facts", "https://example.invalid/mcp", agent, 1 hours);
        vm.prank(agent);
        spawner.setStatus("scout", "checking 0.0.5");
        (bytes memory result,) = IUniversalResolver(UNIVERSAL).resolve(
            _dns("scout"), abi.encodeCall(ITextResolver.text, (_node("scout"), "status"))
        );
        assertEq(abi.decode(result, (string)), "checking 0.0.5");
    }

    function test_TheOperatorCannotRegisterDirectlyOnTheRegistry() public {
        vm.prank(operator);
        vm.expectRevert();
        ILiveRegistry(REGISTRY).register("sneaky", operator, address(0), address(0), 0, uint64(block.timestamp + 1 days));
    }

    function test_ExpiredWorkersStopResolving() public {
        vm.prank(operator);
        spawner.spawn("scout", "gathers facts", "https://example.invalid/mcp", agent, 1 hours);
        skip(1 hours + 1);
        assertEq(spawner.liveCount(), 0);
        assertEq(ILiveRegistry(REGISTRY).getResolver("scout"), address(0));
    }
}
