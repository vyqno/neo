// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

import {Test} from "forge-std/Test.sol";
import {NeoVerdictResolver} from "src/NeoVerdictResolver.sol";

contract NeoVerdictResolverTest is Test {
    NeoVerdictResolver internal resolver;

    address internal owner = makeAddr("owner");
    uint256 internal signerKey = 0xA11CE;
    address internal signerAddr;
    string internal constant URL = "https://gateway.invalid/ens/{sender}/{data}.json";
    uint256 internal constant HALF_ORDER = 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;
    uint256 internal constant CURVE_ORDER = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;

    function setUp() public {
        vm.warp(1_800_000_000);
        signerAddr = vm.addr(signerKey);
        resolver = new NeoVerdictResolver(owner, signerAddr, URL);
    }

    function _request(bytes memory name, bytes memory data) internal view returns (bytes memory) {
        return abi.encodeWithSelector(resolver.resolve.selector, name, data);
    }

    function _signed(NeoVerdictResolver target, uint256 key, uint64 expires, bytes memory request, bytes memory result)
        internal
        view
        returns (bytes memory response)
    {
        bytes32 hash = target.signedHash(expires, request, result);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, hash);
        response = abi.encode(result, expires, abi.encodePacked(r, s, v));
    }

    function test_ResolveAlwaysSendsTheCallerToTheGateway() public {
        bytes memory name = hex"05302d302d35";
        bytes memory data = hex"1234";
        string[] memory urls = new string[](1);
        urls[0] = URL;
        bytes memory callData = _request(name, data);
        vm.expectRevert(
            abi.encodeWithSelector(
                NeoVerdictResolver.OffchainLookup.selector,
                address(resolver),
                urls,
                callData,
                resolver.resolveWithProof.selector,
                callData
            )
        );
        resolver.resolve(name, data);
    }

    function testFuzz_ResolveNeverAnswersOnItsOwn(bytes calldata name, bytes calldata data) public {
        (bool ok, bytes memory out) = address(resolver).call(abi.encodeCall(resolver.resolve, (name, data)));
        assertFalse(ok);
        assertEq(bytes4(out), NeoVerdictResolver.OffchainLookup.selector);
    }

    function test_AGoodAnswerIsReturned() public view {
        bytes memory request = _request("n", "d");
        bytes memory result = abi.encode("caution: the issuer can freeze you");
        uint64 expires = uint64(block.timestamp + 60);
        bytes memory response = _signed(resolver, signerKey, expires, request, result);
        assertEq(resolver.resolveWithProof(response, request), result);
    }

    function testFuzz_AnyResultTheSignerSignsIsReturnedExactly(bytes calldata result, uint64 ttl) public view {
        ttl = uint64(bound(ttl, 0, resolver.MAX_VALIDITY()));
        bytes memory request = _request("n", "d");
        uint64 expires = uint64(block.timestamp) + ttl;
        bytes memory response = _signed(resolver, signerKey, expires, request, result);
        assertEq(resolver.resolveWithProof(response, request), result);
    }

    function testFuzz_ADifferentResultFailsTheSignature(bytes calldata result, bytes calldata other) public {
        vm.assume(keccak256(result) != keccak256(other));
        bytes memory request = _request("n", "d");
        uint64 expires = uint64(block.timestamp + 60);
        bytes memory signedForResult = _signed(resolver, signerKey, expires, request, result);
        (, uint64 e, bytes memory sig) = abi.decode(signedForResult, (bytes, uint64, bytes));
        vm.expectRevert(NeoVerdictResolver.NeoVerdictResolver__BadSignature.selector);
        resolver.resolveWithProof(abi.encode(other, e, sig), request);
    }

    function testFuzz_AnAnswerToAnotherQuestionIsRejected(bytes calldata otherName) public {
        bytes memory asked = _request("0-0-5", "text");
        bytes memory other = _request(otherName, "text");
        vm.assume(keccak256(asked) != keccak256(other));
        bytes memory result = abi.encode("fine");
        bytes memory response = _signed(resolver, signerKey, uint64(block.timestamp + 60), other, result);
        vm.expectRevert(NeoVerdictResolver.NeoVerdictResolver__BadSignature.selector);
        resolver.resolveWithProof(response, asked);
    }

    function test_AnAnswerMadeForAnotherResolverIsRejected() public {
        NeoVerdictResolver twin = new NeoVerdictResolver(owner, signerAddr, URL);
        bytes memory request = _request("n", "d");
        bytes memory response = _signed(twin, signerKey, uint64(block.timestamp + 60), request, abi.encode("x"));
        vm.expectRevert(NeoVerdictResolver.NeoVerdictResolver__BadSignature.selector);
        resolver.resolveWithProof(response, request);
    }

    function testFuzz_AnotherSignerIsRejected(uint256 key) public {
        key = bound(key, 1, CURVE_ORDER - 1);
        vm.assume(key != signerKey);
        bytes memory request = _request("n", "d");
        bytes memory response = _signed(resolver, key, uint64(block.timestamp + 60), request, abi.encode("x"));
        vm.expectRevert(NeoVerdictResolver.NeoVerdictResolver__BadSignature.selector);
        resolver.resolveWithProof(response, request);
    }

    function test_AnExpiredAnswerIsRejected() public {
        bytes memory request = _request("n", "d");
        uint64 expires = uint64(block.timestamp + 60);
        bytes memory response = _signed(resolver, signerKey, expires, request, abi.encode("x"));
        vm.warp(expires + 1);
        vm.expectRevert(NeoVerdictResolver.NeoVerdictResolver__Expired.selector);
        resolver.resolveWithProof(response, request);
    }

    function test_AnAnswerThatLivesTooLongIsRejected() public {
        bytes memory request = _request("n", "d");
        uint64 expires = uint64(block.timestamp) + resolver.MAX_VALIDITY() + 1;
        bytes memory response = _signed(resolver, signerKey, expires, request, abi.encode("x"));
        vm.expectRevert(NeoVerdictResolver.NeoVerdictResolver__TooFarAhead.selector);
        resolver.resolveWithProof(response, request);
    }

    function test_TheDeadlineItselfIsStillValid() public view {
        bytes memory request = _request("n", "d");
        uint64 expires = uint64(block.timestamp);
        bytes memory response = _signed(resolver, signerKey, expires, request, abi.encode("x"));
        assertEq(resolver.resolveWithProof(response, request), abi.encode("x"));
    }

    function test_TheMalleableTwinOfAGoodSignatureIsRejected() public {
        bytes memory request = _request("n", "d");
        bytes memory result = abi.encode("x");
        uint64 expires = uint64(block.timestamp + 60);
        bytes32 hash = resolver.signedHash(expires, request, result);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, hash);
        bytes32 twinS = bytes32(CURVE_ORDER - uint256(s));
        uint8 twinV = v == 27 ? 28 : 27;
        assertGt(uint256(twinS), HALF_ORDER);
        vm.expectRevert(NeoVerdictResolver.NeoVerdictResolver__BadSignature.selector);
        resolver.resolveWithProof(abi.encode(result, expires, abi.encodePacked(r, twinS, twinV)), request);
    }

    function testFuzz_ASignatureOfTheWrongLengthIsRejected(bytes calldata junk) public {
        vm.assume(junk.length != 65);
        bytes memory request = _request("n", "d");
        vm.expectRevert(NeoVerdictResolver.NeoVerdictResolver__BadSignature.selector);
        resolver.resolveWithProof(abi.encode(abi.encode("x"), uint64(block.timestamp + 60), junk), request);
    }

    function test_OnlyTheOwnerCanReplaceTheSignerAndUrl() public {
        address stranger = makeAddr("stranger");
        vm.startPrank(stranger);
        vm.expectRevert(NeoVerdictResolver.NeoVerdictResolver__NotAllowed.selector);
        resolver.setSigner(stranger);
        vm.expectRevert(NeoVerdictResolver.NeoVerdictResolver__NotAllowed.selector);
        resolver.setUrl("https://evil.invalid");
        vm.stopPrank();

        vm.startPrank(owner);
        resolver.setSigner(stranger);
        resolver.setUrl("https://new.invalid");
        vm.stopPrank();
        assertEq(resolver.signer(), stranger);
        assertEq(resolver.url(), "https://new.invalid");
    }

    function test_ARotatedSignerInvalidatesTheOldOne() public {
        bytes memory request = _request("n", "d");
        bytes memory response = _signed(resolver, signerKey, uint64(block.timestamp + 60), request, abi.encode("x"));
        vm.prank(owner);
        resolver.setSigner(makeAddr("new signer"));
        vm.expectRevert(NeoVerdictResolver.NeoVerdictResolver__BadSignature.selector);
        resolver.resolveWithProof(response, request);
    }

    function test_SettingsMustMakeSense() public {
        vm.startPrank(owner);
        vm.expectRevert(NeoVerdictResolver.NeoVerdictResolver__BadSetting.selector);
        resolver.setSigner(address(0));
        vm.expectRevert(NeoVerdictResolver.NeoVerdictResolver__BadSetting.selector);
        resolver.setUrl("");
        vm.stopPrank();
        vm.expectRevert(NeoVerdictResolver.NeoVerdictResolver__BadSetting.selector);
        new NeoVerdictResolver(address(0), signerAddr, URL);
        vm.expectRevert(NeoVerdictResolver.NeoVerdictResolver__BadSetting.selector);
        new NeoVerdictResolver(owner, address(0), URL);
        vm.expectRevert(NeoVerdictResolver.NeoVerdictResolver__BadSetting.selector);
        new NeoVerdictResolver(owner, signerAddr, "");
    }

    function test_ItAdvertisesTheWildcardResolverInterface() public view {
        assertTrue(resolver.supportsInterface(0x01ffc9a7));
        assertTrue(resolver.supportsInterface(0x9061b923));
        assertFalse(resolver.supportsInterface(0xffffffff));
        assertEq(NeoVerdictResolver.resolve.selector, bytes4(0x9061b923));
    }
}
