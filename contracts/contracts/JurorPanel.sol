// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

interface IPanelMarket {
    function deals(uint256 id)
        external
        view
        returns (
            address customer,
            address provider,
            uint256 amount,
            uint64 deadline,
            uint64 reviewSeconds,
            uint64 reviewEnds,
            uint64 resolveBy,
            uint8 status,
            string memory title
        );

    function resolve(uint256 id, uint16 providerShareBps, string calldata ruling) external;
}

interface IPanelIdentity {
    function isVerified(address account) external view returns (bool);
}

/// @title JurorPanel
/// @notice Settles disputes with three jurors instead of one referee. Set this
/// contract as the market's referee. Each case picks three jurors from the
/// panel, excluding the two sides of the deal. The median vote becomes the
/// ruling. If nobody votes, the market's own timeout split still applies, so
/// money never stays stuck.
contract JurorPanel is Ownable {
    uint256 public constant PANEL_SIZE = 3;
    uint256 public constant MIN_VOTES = 2;
    uint8 private constant STATUS_DISPUTED = 5;

    struct Case {
        address[3] panel;
        uint16[3] shares;
        bool[3] voted;
        uint8 votes;
        uint64 openedAt;
        uint64 voteDeadline;
        bool finalized;
    }

    IPanelMarket public immutable market;
    IPanelIdentity public identityGate;
    uint64 public voteSeconds = 1 days;

    address[] public jurors;
    mapping(address => uint256) private _slot; // position in jurors, plus one
    mapping(uint256 => Case) private _cases;

    event JurorAdded(address indexed juror);
    event JurorRemoved(address indexed juror);
    event IdentityGateChanged(address gate);
    event VoteSecondsChanged(uint64 voteSeconds);
    event CaseOpened(uint256 indexed dealId, address[3] panel, uint64 voteDeadline);
    event Voted(uint256 indexed dealId, address indexed juror, uint16 providerShareBps);
    event CaseFinalized(uint256 indexed dealId, uint16 providerShareBps, uint8 votes);

    constructor(address _market) Ownable(msg.sender) {
        require(_market != address(0), "Zero address");
        market = IPanelMarket(_market);
    }

    // The panel

    function addJuror(address juror) external onlyOwner {
        _add(juror);
    }

    /// @notice Self-registration, open only while an identity gate is set and
    /// the caller passes it.
    function joinPanel() external {
        require(address(identityGate) != address(0), "Self-registration is off");
        require(identityGate.isVerified(msg.sender), "Not verified");
        _add(msg.sender);
    }

    function removeJuror(address juror) external onlyOwner {
        _remove(juror);
    }

    function leavePanel() external {
        _remove(msg.sender);
    }

    function jurorCount() external view returns (uint256) {
        return jurors.length;
    }

    function isJuror(address account) external view returns (bool) {
        return _slot[account] != 0;
    }

    function _add(address juror) private {
        require(juror != address(0), "Zero address");
        require(_slot[juror] == 0, "Already on the panel");
        jurors.push(juror);
        _slot[juror] = jurors.length;
        emit JurorAdded(juror);
    }

    function _remove(address juror) private {
        uint256 slot = _slot[juror];
        require(slot != 0, "Not on the panel");
        address last = jurors[jurors.length - 1];
        jurors[slot - 1] = last;
        _slot[last] = slot;
        jurors.pop();
        delete _slot[juror];
        emit JurorRemoved(juror);
    }

    // Cases

    /// @notice Anyone can open the case for a deal that is in dispute.
    function openCase(uint256 dealId) external {
        Case storage c = _cases[dealId];
        require(c.openedAt == 0, "Case already open");

        (address customer, address provider, , , , , , uint8 status, ) = market.deals(dealId);
        require(status == STATUS_DISPUTED, "No open dispute");

        (address[] memory pool, uint256 n) = _eligible(customer, provider);
        require(n >= PANEL_SIZE, "Not enough jurors");

        _draw(c, pool, n, dealId);

        c.openedAt = uint64(block.timestamp);
        c.voteDeadline = uint64(block.timestamp) + voteSeconds;
        emit CaseOpened(dealId, c.panel, c.voteDeadline);
    }

    /// @dev Everyone on the panel except the two sides of the deal.
    function _eligible(address customer, address provider)
        private
        view
        returns (address[] memory pool, uint256 n)
    {
        pool = new address[](jurors.length);
        for (uint256 i = 0; i < jurors.length; i++) {
            address j = jurors[i];
            if (j != customer && j != provider) {
                pool[n] = j;
                n++;
            }
        }
    }

    /// @dev A partial shuffle picks three distinct jurors. The seed comes from
    /// a recent block hash, which is fine for a prototype but can be
    /// influenced by block producers.
    function _draw(Case storage c, address[] memory pool, uint256 n, uint256 dealId) private {
        uint256 seed = uint256(
            keccak256(abi.encodePacked(blockhash(block.number - 1), dealId, block.timestamp))
        );
        for (uint256 k = 0; k < PANEL_SIZE; k++) {
            uint256 pick = k + (uint256(keccak256(abi.encodePacked(seed, k))) % (n - k));
            (pool[k], pool[pick]) = (pool[pick], pool[k]);
            c.panel[k] = pool[k];
        }
    }

    /// @notice A selected juror says how much of the money the provider gets.
    function vote(uint256 dealId, uint16 providerShareBps) external {
        Case storage c = _cases[dealId];
        require(c.openedAt != 0, "No case");
        require(!c.finalized, "Case closed");
        require(block.timestamp <= c.voteDeadline, "Voting is over");
        require(providerShareBps <= 10_000, "Bad share");

        uint256 slot = PANEL_SIZE;
        for (uint256 i = 0; i < PANEL_SIZE; i++) {
            if (c.panel[i] == msg.sender) {
                slot = i;
                break;
            }
        }
        require(slot < PANEL_SIZE, "Not on the panel");
        require(!c.voted[slot], "Already voted");

        c.voted[slot] = true;
        c.shares[slot] = providerShareBps;
        c.votes += 1;
        emit Voted(dealId, msg.sender, providerShareBps);
    }

    /// @notice Anyone can settle the case once all three jurors have voted, or
    /// after the deadline if at least two have. With fewer votes the market's own
    /// timeout split applies, so one juror can never decide a case alone.
    function finalize(uint256 dealId) external {
        Case storage c = _cases[dealId];
        require(c.openedAt != 0, "No case");
        require(!c.finalized, "Already finalized");
        require(
            c.votes == PANEL_SIZE || (block.timestamp > c.voteDeadline && c.votes >= MIN_VOTES),
            "Waiting for votes"
        );

        c.finalized = true;
        uint16 share = _decision(c);
        market.resolve(
            dealId,
            share,
            string.concat(
                "Verified juror panel: ",
                _toString(share),
                " of 10000 to the provider, ",
                _toString(c.votes),
                " votes"
            )
        );
        emit CaseFinalized(dealId, share, c.votes);
    }

    /// @dev The median of the votes cast. Two votes use their average.
    function _decision(Case storage c) private view returns (uint16) {
        uint16[3] memory v;
        uint256 n;
        for (uint256 i = 0; i < PANEL_SIZE; i++) {
            if (c.voted[i]) {
                v[n] = c.shares[i];
                n++;
            }
        }
        for (uint256 i = 1; i < n; i++) {
            uint16 x = v[i];
            uint256 j = i;
            while (j > 0 && v[j - 1] > x) {
                v[j] = v[j - 1];
                j--;
            }
            v[j] = x;
        }
        if (n == 1) return v[0];
        if (n == 2) return uint16((uint256(v[0]) + uint256(v[1])) / 2);
        return v[1];
    }

    /// @dev A small number-to-text helper, written here so the contract does
    /// not need a library that uses newer EVM instructions.
    function _toString(uint256 value) private pure returns (string memory) {
        if (value == 0) return "0";
        uint256 temp = value;
        uint256 digits;
        while (temp != 0) {
            digits++;
            temp /= 10;
        }
        bytes memory buffer = new bytes(digits);
        while (value != 0) {
            digits--;
            buffer[digits] = bytes1(uint8(48 + (value % 10)));
            value /= 10;
        }
        return string(buffer);
    }

    function getCase(uint256 dealId)
        external
        view
        returns (
            address[3] memory panel,
            bool[3] memory voted,
            uint16[3] memory shares,
            uint8 votes,
            uint64 voteDeadline,
            bool finalized
        )
    {
        Case storage c = _cases[dealId];
        return (c.panel, c.voted, c.shares, c.votes, c.voteDeadline, c.finalized);
    }

    // Settings

    /// @notice Use the zero address to switch self-registration off.
    function setIdentityGate(address gate) external onlyOwner {
        require(gate == address(0) || gate.code.length > 0, "Not a contract");
        identityGate = IPanelIdentity(gate);
        emit IdentityGateChanged(gate);
    }

    /// @notice Keep this shorter than the market's resolve window.
    function setVoteSeconds(uint64 seconds_) external onlyOwner {
        require(seconds_ >= 60 && seconds_ <= 14 days, "Bad time");
        voteSeconds = seconds_;
        emit VoteSecondsChanged(seconds_);
    }
}