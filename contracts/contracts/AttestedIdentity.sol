// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title AttestedIdentity
/// @notice Lets contracts ask "does this wallet have an active ME ID?". Contracts
/// cannot read the Hub's ME ID registry, so a signer (the attester) checks the
/// registry off-chain and signs a short-lived statement for the wallet. Anyone
/// can submit that statement here. Other contracts then call isVerified.
/// Trust assumption: the attester key. Rotate it with setAttester.
contract AttestedIdentity is Ownable {
    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant NAME_HASH = keccak256("MEStation ME ID");
    bytes32 private constant VERSION_HASH = keccak256("1");
    bytes32 private constant ATTESTATION_TYPEHASH =
        keccak256("Attestation(address wallet,bytes32 meIdHash,uint8 tier,uint64 expiry)");

    // Half the order of the secp256k1 curve. Signatures with a larger s value
    // are rejected, so a signature cannot be reused in a second form.
    uint256 private constant HALF_ORDER =
        0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

    struct Record {
        uint64 expiry;
        uint8 tier; // 1 real person, 2 advanced
        bytes32 meIdHash; // keccak256 of the ME ID (DID) text
    }

    address public attester;
    uint64 public maxLifetime = 7 days;

    mapping(address => Record) public records;
    mapping(bytes32 => address) public walletOf; // who holds this ME ID

    event Attested(address indexed wallet, bytes32 meIdHash, uint8 tier, uint64 expiry);
    event Revoked(address indexed wallet);
    event AttesterChanged(address attester);
    event MaxLifetimeChanged(uint64 maxLifetime);

    constructor(address attester_) Ownable(msg.sender) {
        require(attester_ != address(0), "Zero address");
        attester = attester_;
        emit AttesterChanged(attester_);
    }

    function domainSeparator() public view returns (bytes32) {
        return keccak256(
            abi.encode(DOMAIN_TYPEHASH, NAME_HASH, VERSION_HASH, block.chainid, address(this))
        );
    }

    /// @notice Store a signed statement that `wallet` has an active ME ID.
    /// Anyone can submit it. The wallet usually does, and pays the gas.
    function attest(
        address wallet,
        bytes32 meIdHash,
        uint8 tier,
        uint64 expiry,
        bytes calldata signature
    ) external {
        require(wallet != address(0), "Zero address");
        require(tier >= 1, "Bad tier");
        require(expiry > block.timestamp, "Attestation expired");
        require(expiry <= block.timestamp + maxLifetime, "Attestation lasts too long");

        bytes32 structHash = keccak256(
            abi.encode(ATTESTATION_TYPEHASH, wallet, meIdHash, tier, expiry)
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash));
        require(_recover(digest, signature) == attester, "Bad signature");

        // An older statement can never replace a newer one.
        require(expiry > records[wallet].expiry, "Newer attestation already stored");

        // One ME ID backs one wallet at a time.
        address holder = walletOf[meIdHash];
        if (holder != address(0) && holder != wallet) {
            Record storage other = records[holder];
            require(
                other.expiry <= block.timestamp || other.meIdHash != meIdHash,
                "ME ID in use by another wallet"
            );
        }

        walletOf[meIdHash] = wallet;
        records[wallet] = Record({expiry: expiry, tier: tier, meIdHash: meIdHash});
        emit Attested(wallet, meIdHash, tier, expiry);
    }

    /// @notice The question other contracts ask.
    function isVerified(address account) external view returns (bool) {
        return records[account].expiry > block.timestamp;
    }

    /// @notice 0 when the wallet is not verified right now.
    function tierOf(address account) external view returns (uint8) {
        Record storage r = records[account];
        return r.expiry > block.timestamp ? r.tier : 0;
    }

    function _recover(bytes32 digest, bytes calldata signature) private pure returns (address) {
        if (signature.length != 65) return address(0);
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := calldataload(signature.offset)
            s := calldataload(add(signature.offset, 0x20))
            v := byte(0, calldataload(add(signature.offset, 0x40)))
        }
        if (uint256(s) > HALF_ORDER) return address(0);
        if (v < 27) v += 27;
        if (v != 27 && v != 28) return address(0);
        return ecrecover(digest, v, r, s);
    }

    // Owner settings

    /// @notice Remove a wallet's verification, for example after a leaked key.
    function revoke(address wallet) external onlyOwner {
        delete records[wallet];
        emit Revoked(wallet);
    }

    function setAttester(address attester_) external onlyOwner {
        require(attester_ != address(0), "Zero address");
        attester = attester_;
        emit AttesterChanged(attester_);
    }

    function setMaxLifetime(uint64 seconds_) external onlyOwner {
        require(seconds_ >= 1 hours && seconds_ <= 30 days, "Bad time");
        maxLifetime = seconds_;
        emit MaxLifetimeChanged(seconds_);
    }
}