// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

/**
 * @title NeoVerdictResolver
 * @notice Resolver for `check.neo.vyqno.eth` and everything below it (ENSIP-10 wildcard). A name such as
 *         `0-0-5.check.neo.vyqno.eth` answers with what the issuer of Hedera token 0.0.5 can do to a holder,
 *         so any app that resolves ENS names can ask Neo, with no API key.
 * @dev    The answer is computed off chain by Neo's gateway and delivered with EIP-3668 (CCIP-Read). This
 *         contract accepts it only if the gateway signed it for this resolver, for this exact request, and
 *         recently. It cannot be fooled by a replayed answer to another question or another resolver.
 *         The owner can replace the signer and the gateway URL. It trusts the signer for the content of
 *         the verdict, and says so: the verdict is a claim by Neo, with the evidence one HTTP call away.
 * @custom:security-contact https://github.com/vyqno/neo
 */
contract NeoVerdictResolver {
    /*//////////////////////////////////////////////////////////////
                                CONSTANTS
    //////////////////////////////////////////////////////////////*/

    /// @notice A signed answer is valid for this long at most, so a stale verdict cannot be replayed later.
    uint64 public constant MAX_VALIDITY = 10 minutes;

    bytes4 private constant ERC165_ID = 0x01ffc9a7;
    bytes4 private constant EXTENDED_RESOLVER_ID = 0x9061b923; // resolve(bytes,bytes)
    // Signatures with s above half the curve order are the malleable twin of a valid one.
    uint256 private constant HALF_ORDER = 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

    /*//////////////////////////////////////////////////////////////
                                 STATE
    //////////////////////////////////////////////////////////////*/

    address public immutable OWNER;

    address public signer;
    string public url;

    /*//////////////////////////////////////////////////////////////
                                 EVENTS
    //////////////////////////////////////////////////////////////*/

    event SignerSet(address signer);
    event UrlSet(string url);

    /*//////////////////////////////////////////////////////////////
                                 ERRORS
    //////////////////////////////////////////////////////////////*/

    /// @dev EIP-3668: the caller is asked to fetch `urls` and come back to `callbackFunction`.
    error OffchainLookup(address sender, string[] urls, bytes callData, bytes4 callbackFunction, bytes extraData);

    error NeoVerdictResolver__NotAllowed();
    error NeoVerdictResolver__BadSetting();
    error NeoVerdictResolver__BadSignature();
    error NeoVerdictResolver__Expired();
    error NeoVerdictResolver__TooFarAhead();

    /*//////////////////////////////////////////////////////////////
                               CONSTRUCTOR
    //////////////////////////////////////////////////////////////*/

    /// @param owner_ Who may replace the signer and the URL.
    /// @param signer_ The gateway's signing address.
    /// @param url_ Gateway URL template, for example `https://host/ens/{sender}/{data}.json`.
    constructor(address owner_, address signer_, string memory url_) {
        if (owner_ == address(0) || signer_ == address(0) || bytes(url_).length == 0) {
            revert NeoVerdictResolver__BadSetting();
        }
        OWNER = owner_;
        signer = signer_;
        url = url_;
    }

    /*//////////////////////////////////////////////////////////////
                    USER-FACING STATE-CHANGING FUNCTIONS
    //////////////////////////////////////////////////////////////*/

    function setSigner(address signer_) external {
        if (msg.sender != OWNER) revert NeoVerdictResolver__NotAllowed();
        if (signer_ == address(0)) revert NeoVerdictResolver__BadSetting();
        signer = signer_;
        emit SignerSet(signer_);
    }

    function setUrl(string calldata url_) external {
        if (msg.sender != OWNER) revert NeoVerdictResolver__NotAllowed();
        if (bytes(url_).length == 0) revert NeoVerdictResolver__BadSetting();
        url = url_;
        emit UrlSet(url_);
    }

    /*//////////////////////////////////////////////////////////////
                    USER-FACING READ-ONLY FUNCTIONS
    //////////////////////////////////////////////////////////////*/

    /// @notice ENSIP-10 entry point. Always sends the caller to the gateway with the question unchanged.
    function resolve(bytes calldata name, bytes calldata data) external view returns (bytes memory) {
        string[] memory urls = new string[](1);
        urls[0] = url;
        bytes memory callData = abi.encodeWithSelector(this.resolve.selector, name, data);
        revert OffchainLookup(address(this), urls, callData, this.resolveWithProof.selector, callData);
    }

    /// @notice Callback. Returns the gateway's answer if it is signed, fresh, and for this exact question.
    /// @param response `abi.encode(bytes result, uint64 expires, bytes signature)` from the gateway.
    /// @param extraData The original question, exactly as `resolve` put it in `OffchainLookup`.
    function resolveWithProof(bytes calldata response, bytes calldata extraData) external view returns (bytes memory) {
        (bytes memory result, uint64 expires, bytes memory signature) = abi.decode(response, (bytes, uint64, bytes));
        if (expires < block.timestamp) revert NeoVerdictResolver__Expired();
        if (expires > block.timestamp + MAX_VALIDITY) revert NeoVerdictResolver__TooFarAhead();
        if (_recover(signedHash(expires, extraData, result), signature) != signer) {
            revert NeoVerdictResolver__BadSignature();
        }
        return result;
    }

    /// @notice What the gateway signs. Binds the answer to this resolver, the question, and the deadline.
    function signedHash(uint64 expires, bytes memory request, bytes memory result) public view returns (bytes32) {
        return keccak256(abi.encodePacked(hex"1900", address(this), expires, keccak256(request), keccak256(result)));
    }

    function supportsInterface(bytes4 interfaceId) external pure returns (bool) {
        return interfaceId == ERC165_ID || interfaceId == EXTENDED_RESOLVER_ID;
    }

    /*//////////////////////////////////////////////////////////////
                    INTERNAL READ-ONLY FUNCTIONS
    //////////////////////////////////////////////////////////////*/

    function _recover(bytes32 hash, bytes memory signature) private pure returns (address) {
        if (signature.length != 65) return address(0);
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly ("memory-safe") {
            r := mload(add(signature, 0x20))
            s := mload(add(signature, 0x40))
            v := byte(0, mload(add(signature, 0x60)))
        }
        if (uint256(s) > HALF_ORDER || (v != 27 && v != 28)) return address(0);
        return ecrecover(hash, v, r, s);
    }
}
