// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice The parts of an ENSv2 PermissionedRegistry that Neo's contracts use.
///         Neo's registry is the subregistry under `neo.vyqno.eth` on Sepolia.
interface INeoRegistry {
    function register(
        string calldata label,
        address owner,
        address subregistry,
        address resolver,
        uint256 roleBitmap,
        uint64 expiry
    ) external returns (uint256 tokenId);

    function unregister(uint256 anyId) external;

    function renew(uint256 anyId, uint64 newExpiry) external;

    function getExpiry(uint256 anyId) external view returns (uint64);
}
