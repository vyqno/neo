// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PulseRenewer, IPulseRegistry} from "../src/PulseRenewer.sol";

// Fork tests against live ENSv2 on Sepolia. Run: forge test --fork-url <sepolia rpc>

interface Vm {
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function warp(uint256) external;
    function expectRevert(bytes4) external;
    function addr(uint256) external returns (address);
    function sign(uint256, bytes32) external returns (uint8, bytes32, bytes32);
}

interface ILiveRegistry {
    function grantRootRoles(uint256 roleBitmap, address account) external returns (bool);
    function register(string calldata, address, address, address, uint256, uint64) external returns (uint256);
    function getExpiry(uint256 anyId) external view returns (uint64);
}

contract PulseRenewerTest {
    Vm constant vm = Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);
    address constant OWNER = 0xc4b02aE9603D3d9CD5653760dbdF337F6c552c0A;
    address constant REGISTRY = 0xAf6e4c526e8eDB8Aa522548D9c7b69EDBb187e8A;
    uint256 constant ROLE_RENEW = 1 << 16;
    uint256 constant GUARD_KEY = 0xA11CE; // throwaway test value
    uint64 constant STEP = 1 hours;
    uint256 constant ALIVE = uint256(keccak256("alive"));

    PulseRenewer renewer;

    function setUp() public {
        renewer = new PulseRenewer(IPulseRegistry(REGISTRY), OWNER, STEP);
        vm.startPrank(OWNER);
        ILiveRegistry(REGISTRY).grantRootRoles(ROLE_RENEW, address(renewer));
        ILiveRegistry(REGISTRY).register("alive", OWNER, address(0), address(0), 0, uint64(block.timestamp + STEP));
        renewer.setGuard(vm.addr(GUARD_KEY));
        vm.stopPrank();
    }

    function _expiry() internal view returns (uint64) {
        return ILiveRegistry(REGISTRY).getExpiry(ALIVE);
    }

    function _sign(uint256 key, bytes32 statement) internal returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, renewer.digest(statement));
        return abi.encodePacked(r, s, v);
    }

    function test_guardStatementAddsExactlyOneStep() public {
        uint64 before = _expiry();
        bytes32 statement = keccak256("revenue-1");
        renewer.beat(statement, _sign(GUARD_KEY, statement));
        require(_expiry() == before + STEP, "one step");
    }

    function test_statementWorksOnlyOnce() public {
        bytes32 statement = keccak256("revenue-1");
        bytes memory signature = _sign(GUARD_KEY, statement);
        renewer.beat(statement, signature);
        vm.expectRevert(PulseRenewer.StatementUsed.selector);
        renewer.beat(statement, signature);
    }

    function test_otherSignerIsRejected() public {
        bytes32 statement = keccak256("revenue-1");
        bytes memory signature = _sign(0xB0B, statement);
        vm.expectRevert(PulseRenewer.NotGuard.selector);
        renewer.beat(statement, signature);
    }

    function test_deadStaysDead() public {
        bytes32 statement = keccak256("revenue-late");
        bytes memory signature = _sign(GUARD_KEY, statement);
        vm.warp(block.timestamp + STEP + 1);
        vm.expectRevert(PulseRenewer.Dead.selector);
        renewer.beat(statement, signature);
    }

    function test_pulseCannotBeStockpiled() public {
        uint256 accepted;
        for (uint256 i = 0; i < 40; i++) {
            bytes32 statement = keccak256(abi.encode("r", i));
            bytes memory signature = _sign(GUARD_KEY, statement);
            try renewer.beat(statement, signature) {
                accepted++;
            } catch {
                break;
            }
        }
        require(accepted == 23, "capped");
        require(_expiry() <= block.timestamp + renewer.MAX_AHEAD(), "ahead");
    }

    function test_onlyOwnerSetsGuard() public {
        vm.expectRevert(PulseRenewer.NotAllowed.selector);
        renewer.setGuard(address(this));
    }
}
