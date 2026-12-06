// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {INeoRegistry} from "src/interfaces/INeoRegistry.sol";

/// @notice A small stand-in for the ENSv2 registry that behaves the way the real one does for the calls
///         Neo's contracts make: only granted callers may act, a live label cannot be registered again,
///         and `renew` can only lengthen a name.
contract MockRegistry is INeoRegistry {
    error MockRegistry__NotGranted();
    error MockRegistry__AlreadyRegistered();
    error MockRegistry__NotRegistered();
    error MockRegistry__NotLonger();

    mapping(address caller => bool isGranted) public granted;
    mapping(uint256 id => uint64 expiry) public expiries;
    mapping(uint256 id => address resolver) public resolvers;

    modifier onlyGranted() {
        if (!granted[msg.sender]) revert MockRegistry__NotGranted();
        _;
    }

    function grant(address who) external {
        granted[who] = true;
    }

    function register(string calldata label, address, address, address resolver, uint256, uint64 expiry)
        external
        onlyGranted
        returns (uint256 id)
    {
        id = uint256(keccak256(bytes(label)));
        if (expiries[id] > block.timestamp) revert MockRegistry__AlreadyRegistered();
        expiries[id] = expiry;
        resolvers[id] = resolver;
    }

    function unregister(uint256 id) external onlyGranted {
        if (expiries[id] <= block.timestamp) revert MockRegistry__NotRegistered();
        delete expiries[id];
        delete resolvers[id];
    }

    function renew(uint256 id, uint64 newExpiry) external onlyGranted {
        if (newExpiry <= expiries[id]) revert MockRegistry__NotLonger();
        expiries[id] = newExpiry;
    }

    function getExpiry(uint256 id) external view returns (uint64) {
        return expiries[id];
    }
}
