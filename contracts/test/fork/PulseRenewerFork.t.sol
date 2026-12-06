// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {PulseRenewer} from "src/PulseRenewer.sol";
import {INeoRegistry} from "src/interfaces/INeoRegistry.sol";

// Fork tests against live ENSv2 on Sepolia. Run: FOUNDRY_PROFILE=fork forge test --fork-url <sepolia rpc>

interface ILiveRegistry {
    function grantRootRoles(uint256 roleBitmap, address account) external returns (bool);
    function register(string calldata, address, address, address, uint256, uint64) external returns (uint256);
}

contract PulseRenewerForkTest is Test {
    address internal constant OWNER = 0xc4b02aE9603D3d9CD5653760dbdF337F6c552c0A;
    address internal constant REGISTRY = 0xAf6e4c526e8eDB8Aa522548D9c7b69EDBb187e8A;
    uint256 internal constant ROLE_RENEW = 1 << 16;
    uint256 internal constant GUARD_KEY = 0xA11CE; // throwaway test value
    uint64 internal constant STEP = 1 hours;
    uint256 internal constant ALIVE = uint256(keccak256("alive"));

    PulseRenewer internal renewer;

    function setUp() public {
        renewer = new PulseRenewer(INeoRegistry(REGISTRY), OWNER, STEP, 3);
        vm.startPrank(OWNER);
        ILiveRegistry(REGISTRY).grantRootRoles(ROLE_RENEW, address(renewer));
        ILiveRegistry(REGISTRY).register("alive", OWNER, address(0), address(0), 0, uint64(block.timestamp + STEP));
        renewer.setGuard(vm.addr(GUARD_KEY));
        vm.stopPrank();
    }

    function _sign(bytes32 statement, uint32 interactions) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(GUARD_KEY, renewer.digest(statement, interactions));
        return abi.encodePacked(r, s, v);
    }

    function test_AGuardStatementAddsOneStepOnTheLiveRegistry() public {
        uint64 before = INeoRegistry(REGISTRY).getExpiry(ALIVE);
        bytes32 statement = keccak256("calls-1");
        renewer.beat(statement, 5, _sign(statement, 5));
        assertEq(INeoRegistry(REGISTRY).getExpiry(ALIVE), before + STEP);
    }

    function test_ADeadPulseStaysDeadOnTheLiveRegistry() public {
        bytes32 statement = keccak256("late");
        bytes memory signature = _sign(statement, 5);
        skip(STEP + 1);
        vm.expectRevert(PulseRenewer.PulseRenewer__Dead.selector);
        renewer.beat(statement, 5, signature);
    }
}
