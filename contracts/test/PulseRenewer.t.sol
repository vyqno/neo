// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {PulseRenewer} from "src/PulseRenewer.sol";
import {INeoRegistry} from "src/interfaces/INeoRegistry.sol";
import {MockRegistry} from "test/mocks/MockRegistry.sol";

contract PulseRenewerTest is Test {
    uint256 internal constant ALIVE = uint256(keccak256("alive"));
    uint64 internal constant STEP = 1 hours;
    uint32 internal constant MIN = 3;

    MockRegistry internal registry;
    PulseRenewer internal renewer;
    address internal owner = makeAddr("owner");
    uint256 internal guardKey = 0xA11CE; // throwaway test value
    address internal guard;

    function setUp() public {
        guard = vm.addr(guardKey);
        registry = new MockRegistry();
        renewer = new PulseRenewer(INeoRegistry(address(registry)), owner, STEP, MIN);
        registry.grant(address(renewer));
        registry.grant(owner);
        vm.startPrank(owner);
        registry.register("alive", owner, address(0), address(0), 0, uint64(block.timestamp + STEP));
        renewer.setGuard(guard);
        vm.stopPrank();
    }

    function _expiry() internal view returns (uint64) {
        return registry.getExpiry(ALIVE);
    }

    function _sign(uint256 key, bytes32 statement, uint32 interactions) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, renewer.digest(statement, interactions));
        return abi.encodePacked(r, s, v);
    }

    /*//////////////////////////////////////////////////////////////
                                  BEAT
    //////////////////////////////////////////////////////////////*/

    function test_Beat_AddsExactlyOneStep() public {
        uint64 before = _expiry();
        bytes32 statement = keccak256("calls-1");
        vm.expectEmit(true, false, false, true);
        emit PulseRenewer.Beat(statement, 5, before + STEP);
        renewer.beat(statement, 5, _sign(guardKey, statement, 5));
        assertEq(_expiry(), before + STEP);
        assertTrue(renewer.used(statement));
    }

    function testFuzz_RevertWhen_TooFewInteractions(uint32 interactions) public {
        interactions = uint32(bound(interactions, 0, MIN - 1));
        bytes32 statement = keccak256("calls-1");
        bytes memory signature = _sign(guardKey, statement, interactions);
        vm.expectRevert(PulseRenewer.PulseRenewer__TooFewInteractions.selector);
        renewer.beat(statement, interactions, signature);
    }

    function testFuzz_RevertWhen_SignedBySomeoneElse(uint256 key) public {
        key = bound(key, 1, SECP256K1_ORDER - 1);
        vm.assume(key != guardKey);
        bytes32 statement = keccak256("calls-1");
        bytes memory signature = _sign(key, statement, 5);
        vm.expectRevert(PulseRenewer.PulseRenewer__NotGuard.selector);
        renewer.beat(statement, 5, signature);
    }

    function test_RevertWhen_StatementIsReplayed() public {
        bytes32 statement = keccak256("calls-1");
        bytes memory signature = _sign(guardKey, statement, 5);
        renewer.beat(statement, 5, signature);
        vm.expectRevert(PulseRenewer.PulseRenewer__StatementUsed.selector);
        renewer.beat(statement, 5, signature);
    }

    function test_RevertWhen_TheCountWasChangedAfterSigning() public {
        bytes32 statement = keccak256("calls-1");
        bytes memory signature = _sign(guardKey, statement, 3);
        vm.expectRevert(PulseRenewer.PulseRenewer__NotGuard.selector);
        renewer.beat(statement, 300, signature);
    }

    function test_RevertWhen_TheStatementWasChangedAfterSigning() public {
        bytes memory signature = _sign(guardKey, keccak256("calls-1"), 5);
        vm.expectRevert(PulseRenewer.PulseRenewer__NotGuard.selector);
        renewer.beat(keccak256("calls-2"), 5, signature);
    }

    function test_RevertWhen_SignatureIsForAnotherChain() public {
        bytes32 statement = keccak256("calls-1");
        bytes memory signature = _sign(guardKey, statement, 5);
        vm.chainId(1);
        vm.expectRevert(PulseRenewer.PulseRenewer__NotGuard.selector);
        renewer.beat(statement, 5, signature);
    }

    function test_RevertWhen_SignatureIsForAnotherRenewer() public {
        PulseRenewer other = new PulseRenewer(INeoRegistry(address(registry)), owner, STEP, MIN);
        bytes32 statement = keccak256("calls-1");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(guardKey, other.digest(statement, 5));
        vm.expectRevert(PulseRenewer.PulseRenewer__NotGuard.selector);
        renewer.beat(statement, 5, abi.encodePacked(r, s, v));
    }

    function test_RevertWhen_TheMalleableTwinOfASignatureIsSent() public {
        bytes32 statement = keccak256("calls-1");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(guardKey, renewer.digest(statement, 5));
        bytes32 twinS = bytes32(SECP256K1_ORDER - uint256(s));
        uint8 twinV = v == 27 ? 28 : 27;
        vm.expectRevert(PulseRenewer.PulseRenewer__NotGuard.selector);
        renewer.beat(statement, 5, abi.encodePacked(r, twinS, twinV));
    }

    function testFuzz_RevertWhen_SignatureIsGarbage(bytes calldata signature) public {
        vm.expectRevert(PulseRenewer.PulseRenewer__NotGuard.selector);
        renewer.beat(keccak256("calls-1"), 5, signature);
    }

    function test_RevertWhen_NoGuardIsSet() public {
        PulseRenewer fresh = new PulseRenewer(INeoRegistry(address(registry)), owner, STEP, MIN);
        registry.grant(address(fresh));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(guardKey, fresh.digest(keccak256("x"), 5));
        vm.expectRevert(PulseRenewer.PulseRenewer__NotGuard.selector);
        fresh.beat(keccak256("x"), 5, abi.encodePacked(r, s, v));
        // A signature that does not recover at all must not match the unset guard either.
        vm.expectRevert(PulseRenewer.PulseRenewer__NotGuard.selector);
        fresh.beat(keccak256("x"), 5, new bytes(65));
    }

    /*//////////////////////////////////////////////////////////////
                              LIFE AND DEATH
    //////////////////////////////////////////////////////////////*/

    function test_RevertWhen_ThePulseHasAlreadyExpired() public {
        bytes32 statement = keccak256("late");
        bytes memory signature = _sign(guardKey, statement, 5);
        skip(STEP);
        vm.expectRevert(PulseRenewer.PulseRenewer__Dead.selector);
        renewer.beat(statement, 5, signature);
    }

    function test_ThePulseCanNeverRunMoreThanADayAhead() public {
        uint256 accepted;
        for (uint256 i; i < 40; ++i) {
            bytes32 statement = keccak256(abi.encode("calls", i));
            bytes memory signature = _sign(guardKey, statement, 5);
            try renewer.beat(statement, 5, signature) {
                ++accepted;
            } catch (bytes memory reason) {
                assertEq(bytes4(reason), PulseRenewer.PulseRenewer__TooFarAhead.selector);
                break;
            }
        }
        // one hour to start with, a step of one hour, and a ceiling of 24 hours
        assertEq(accepted, 23);
        assertLe(_expiry(), block.timestamp + renewer.MAX_AHEAD());
    }

    function testFuzz_ThePulseNeverPassesTheCeilingWhateverTheTiming(uint8 count, uint16 gap) public {
        for (uint256 i; i < count; ++i) {
            skip(bound(gap, 0, STEP / 2));
            bytes32 statement = keccak256(abi.encode(i));
            bytes memory signature = _sign(guardKey, statement, 9);
            try renewer.beat(statement, 9, signature) {} catch {}
            assertLe(_expiry(), block.timestamp + renewer.MAX_AHEAD());
        }
    }

    /*//////////////////////////////////////////////////////////////
                                 OWNER
    //////////////////////////////////////////////////////////////*/

    function testFuzz_RevertWhen_NonOwnerSetsTheGuard(address caller) public {
        vm.assume(caller != owner);
        vm.prank(caller);
        vm.expectRevert(PulseRenewer.PulseRenewer__NotAllowed.selector);
        renewer.setGuard(caller);
    }

    function test_RotatingTheGuardRetiresTheOldKey() public {
        address newGuard = vm.addr(0xB0B);
        vm.prank(owner);
        renewer.setGuard(newGuard);
        bytes32 statement = keccak256("calls-1");
        bytes memory oldSignature = _sign(guardKey, statement, 5);
        vm.expectRevert(PulseRenewer.PulseRenewer__NotGuard.selector);
        renewer.beat(statement, 5, oldSignature);
        renewer.beat(statement, 5, _sign(0xB0B, statement, 5));
    }

    function test_RevertWhen_TheSettingsAreNonsense() public {
        INeoRegistry reg = INeoRegistry(address(registry));
        vm.expectRevert(PulseRenewer.PulseRenewer__BadSetting.selector);
        new PulseRenewer(reg, owner, 0, MIN);
        vm.expectRevert(PulseRenewer.PulseRenewer__BadSetting.selector);
        new PulseRenewer(reg, owner, 1 days + 1, MIN);
        vm.expectRevert(PulseRenewer.PulseRenewer__BadSetting.selector);
        new PulseRenewer(reg, owner, STEP, 0);
    }

    function test_OwnerRevivesADeadPulseOnTheRegistryItself() public {
        skip(STEP);
        assertEq(_expiry() <= block.timestamp, true);
        vm.prank(owner);
        registry.register("alive", owner, address(0), address(0), 0, uint64(block.timestamp + STEP));
        bytes32 statement = keccak256("after-revival");
        renewer.beat(statement, 5, _sign(guardKey, statement, 5));
        assertEq(_expiry(), block.timestamp + 2 * STEP);
    }
}
