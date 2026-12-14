// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IToken {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// Holds deposits of one token. A deposit needs an approval first, which gives the
/// sample dapp the usual two-step "approve, then deposit" flow to test.
contract Vault {
    IToken public immutable token;
    mapping(address => uint256) public balanceOf;

    event Deposited(address indexed account, uint256 amount);
    event Withdrawn(address indexed account, uint256 amount);

    constructor(address token_) {
        token = IToken(token_);
    }

    function deposit(uint256 amount) external {
        require(amount > 0, "Vault: amount is zero");
        balanceOf[msg.sender] += amount;
        require(token.transferFrom(msg.sender, address(this), amount), "Vault: transfer failed");
        emit Deposited(msg.sender, amount);
    }

    function withdraw(uint256 amount) external {
        require(balanceOf[msg.sender] >= amount, "Vault: deposit too low");
        balanceOf[msg.sender] -= amount;
        require(token.transfer(msg.sender, amount), "Vault: transfer failed");
        emit Withdrawn(msg.sender, amount);
    }
}
