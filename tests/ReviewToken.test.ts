import { describe, it, expect, beforeEach } from "vitest";
import { stringAsciiCV, uintCV, principalCV, boolCV, someCV, tupleCV, bufferCV, ClarityType, cvToString } from "@stacks/transactions";

interface Result<T> {
  ok: boolean;
  value: T;
}

type Role = "admin" | "minter" | "pauser";

class ReviewTokenMock {
  state: {
    tokenName: string;
    tokenSymbol: string;
    tokenDecimals: number;
    totalSupply: bigint;
    maxSupply: bigint;
    contractOwner: string;
    paused: boolean;
    metadataFrozen: boolean;
    uri: string;
    initialized: boolean;
    maxMinters: number;
    balances: Map<string, bigint>;
    allowances: Map<string, bigint>;
    blacklisted: Map<string, boolean>;
    roles: Map<string, boolean>;
    minters: Map<string, boolean>;
    mintHistory: Map<string, bigint>;
    burnHistory: Map<string, bigint>;
  } = {
    tokenName: "Review Token",
    tokenSymbol: "RVT",
    tokenDecimals: 6,
    totalSupply: 0n,
    maxSupply: 1000000000000000n,
    contractOwner: "ST1PQHQKV0RJXZHJ1DI0J9M52099Y80RVH7A828AR",
    paused: false,
    metadataFrozen: false,
    uri: "https://reviewchain.com/metadata.json",
    initialized: false,
    maxMinters: 10,
    balances: new Map(),
    allowances: new Map(),
    blacklisted: new Map(),
    roles: new Map(),
    minters: new Map(),
    mintHistory: new Map(),
    burnHistory: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1PQHQKV0RJXZHJ1DI0J9M52099Y80RVH7A828AR";
  ftTransfers: Array<{ amount: bigint; from: string; to: string }> = [];
  ftMints: Array<{ amount: bigint; to: string }> = [];
  ftBurns: Array<{ amount: bigint; from: string }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      tokenName: "Review Token",
      tokenSymbol: "RVT",
      tokenDecimals: 6,
      totalSupply: 0n,
      maxSupply: 1000000000000000n,
      contractOwner: "ST1PQHQKV0RJXZHJ1DI0J9M52099Y80RVH7A828AR",
      paused: false,
      metadataFrozen: false,
      uri: "https://reviewchain.com/metadata.json",
      initialized: false,
      maxMinters: 10,
      balances: new Map(),
      allowances: new Map(),
      blacklisted: new Map(),
      roles: new Map(),
      minters: new Map(),
      mintHistory: new Map(),
      burnHistory: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1PQHQKV0RJXZHJ1DI0J9M52099Y80RVH7A828AR";
    this.ftTransfers = [];
    this.ftMints = [];
    this.ftBurns = [];
  }

  getName(): Result<string> {
    return { ok: true, value: this.state.tokenName };
  }

  getSymbol(): Result<string> {
    return { ok: true, value: this.state.tokenSymbol };
  }

  getDecimals(): Result<number> {
    return { ok: true, value: this.state.tokenDecimals };
  }

  getTotalSupply(): Result<bigint> {
    return { ok: true, value: this.state.totalSupply };
  }

  getBalance(account: string): Result<bigint> {
    return { ok: true, value: this.state.balances.get(account) ?? 0n };
  }

  getAllowance(owner: string, spender: string): Result<bigint> {
    const key = `${owner}-${spender}`;
    return { ok: true, value: this.state.allowances.get(key) ?? 0n };
  }

  getTokenUri(): Result<string | null> {
    return { ok: true, value: this.state.uri };
  }

  isPaused(): Result<boolean> {
    return { ok: true, value: this.state.paused };
  }

  isBlacklisted(account: string): Result<boolean> {
    return { ok: true, value: this.state.blacklisted.get(account) ?? false };
  }

  hasRole(account: string, role: Role): Result<boolean> {
    const key = `${account}-${role}`;
    return { ok: true, value: this.state.roles.get(key) ?? false };
  }

  initialize(name: string, symbol: string, decimals: number, initialSupply: bigint, max: bigint): Result<boolean> {
    if (this.state.initialized) return { ok: false, value: false };
    if (this.caller !== this.state.contractOwner) return { ok: false, value: false };
    if (name.length === 0 || name.length > 32) return { ok: false, value: false };
    if (symbol.length === 0 || symbol.length > 10) return { ok: false, value: false };
    if (decimals > 18) return { ok: false, value: false };
    if (max <= 0n) return { ok: false, value: false };
    this.state.tokenName = name;
    this.state.tokenSymbol = symbol;
    this.state.tokenDecimals = decimals;
    this.state.maxSupply = max;
    this.mintInternal(initialSupply, this.caller);
    this.state.totalSupply = initialSupply;
    this.state.balances.set(this.caller, initialSupply);
    this.setRole(this.caller, "admin", true);
    this.setRole(this.caller, "minter", true);
    this.setRole(this.caller, "pauser", true);
    this.state.minters.set(this.caller, true);
    this.state.initialized = true;
    return { ok: true, value: true };
  }

  private mintInternal(amount: bigint, recipient: string) {
    this.ftMints.push({ amount, to: recipient });
  }

  private burnInternal(amount: bigint, from: string) {
    this.ftBurns.push({ amount, from });
  }

  private transferInternal(amount: bigint, from: string, to: string) {
    this.ftTransfers.push({ amount, from, to });
  }

  private setRole(account: string, role: Role, value: boolean) {
    const key = `${account}-${role}`;
    this.state.roles.set(key, value);
  }

  transfer(amount: bigint, sender: string, recipient: string): Result<boolean> {
    if (this.state.paused) return { ok: false, value: false };
    if (this.state.blacklisted.get(sender) ?? false) return { ok: false, value: false };
    if (this.state.blacklisted.get(recipient) ?? false) return { ok: false, value: false };
    if (this.caller !== sender) return { ok: false, value: false };
    const balance = this.state.balances.get(sender) ?? 0n;
    if (balance < amount) return { ok: false, value: false };
    this.transferInternal(amount, sender, recipient);
    this.state.balances.set(sender, balance - amount);
    this.state.balances.set(recipient, (this.state.balances.get(recipient) ?? 0n) + amount);
    return { ok: true, value: true };
  }

  approve(spender: string, amount: bigint): Result<boolean> {
    if (this.state.paused) return { ok: false, value: false };
    if (amount <= 0n) return { ok: false, value: false };
    if (spender === this.caller) return { ok: false, value: false };
    const key = `${this.caller}-${spender}`;
    this.state.allowances.set(key, amount);
    return { ok: true, value: true };
  }

  transferFrom(owner: string, recipient: string, amount: bigint): Result<boolean> {
    if (this.state.paused) return { ok: false, value: false };
    if (this.state.blacklisted.get(owner) ?? false) return { ok: false, value: false };
    if (this.state.blacklisted.get(recipient) ?? false) return { ok: false, value: false };
    const allowanceKey = `${owner}-${this.caller}`;
    const allowance = this.state.allowances.get(allowanceKey) ?? 0n;
    if (allowance < amount) return { ok: false, value: false };
    const balance = this.state.balances.get(owner) ?? 0n;
    if (balance < amount) return { ok: false, value: false };
    this.transferInternal(amount, owner, recipient);
    this.state.balances.set(owner, balance - amount);
    this.state.balances.set(recipient, (this.state.balances.get(recipient) ?? 0n) + amount);
    this.state.allowances.set(allowanceKey, allowance - amount);
    return { ok: true, value: true };
  }

  mint(amount: bigint, recipient: string): Result<boolean> {
    if (!(this.state.minters.get(this.caller) ?? false)) return { ok: false, value: false };
    if (amount <= 0n) return { ok: false, value: false };
    if (recipient === this.caller) return { ok: false, value: false };
    if (this.state.totalSupply + amount > this.state.maxSupply) return { ok: false, value: false };
    this.mintInternal(amount, recipient);
    this.state.totalSupply += amount;
    this.state.balances.set(recipient, (this.state.balances.get(recipient) ?? 0n) + amount);
    const historyKey = `${this.caller}-${this.blockHeight}`;
    this.state.mintHistory.set(historyKey, amount);
    return { ok: true, value: true };
  }

  burn(amount: bigint): Result<boolean> {
    if (this.state.paused) return { ok: false, value: false };
    if (amount <= 0n) return { ok: false, value: false };
    const balance = this.state.balances.get(this.caller) ?? 0n;
    if (balance < amount) return { ok: false, value: false };
    this.burnInternal(amount, this.caller);
    this.state.totalSupply -= amount;
    this.state.balances.set(this.caller, balance - amount);
    const historyKey = `${this.caller}-${this.blockHeight}`;
    this.state.burnHistory.set(historyKey, amount);
    return { ok: true, value: true };
  }

  pause(): Result<boolean> {
    if (!(this.state.roles.get(`${this.caller}-pauser`) ?? false)) return { ok: false, value: false };
    this.state.paused = true;
    return { ok: true, value: true };
  }

  unpause(): Result<boolean> {
    if (!(this.state.roles.get(`${this.caller}-pauser`) ?? false)) return { ok: false, value: false };
    this.state.paused = false;
    return { ok: true, value: true };
  }

  blacklist(account: string, status: boolean): Result<boolean> {
    if (this.caller !== this.state.contractOwner) return { ok: false, value: false };
    this.state.blacklisted.set(account, status);
    return { ok: true, value: true };
  }

  setUri(newUri: string): Result<boolean> {
    if (this.caller !== this.state.contractOwner) return { ok: false, value: false };
    if (this.state.metadataFrozen) return { ok: false, value: false };
    this.state.uri = newUri;
    return { ok: true, value: true };
  }

  freezeMetadata(): Result<boolean> {
    if (this.caller !== this.state.contractOwner) return { ok: false, value: false };
    this.state.metadataFrozen = true;
    return { ok: true, value: true };
  }

  grantRole(account: string, role: Role): Result<boolean> {
    if (this.caller !== this.state.contractOwner) return { ok: false, value: false };
    if (!["admin", "minter", "pauser"].includes(role)) return { ok: false, value: false };
    const key = `${account}-${role}`;
    if (this.state.roles.get(key) ?? false) return { ok: false, value: false };
    this.state.roles.set(key, true);
    if (role === "minter") {
      if (this.state.minters.size >= this.state.maxMinters) return { ok: false, value: false };
      this.state.minters.set(account, true);
    }
    return { ok: true, value: true };
  }

  revokeRole(account: string, role: Role): Result<boolean> {
    if (this.caller !== this.state.contractOwner) return { ok: false, value: false };
    if (!["admin", "minter", "pauser"].includes(role)) return { ok: false, value: false };
    const key = `${account}-${role}`;
    if (!(this.state.roles.get(key) ?? false)) return { ok: false, value: false };
    this.state.roles.set(key, false);
    if (role === "minter") {
      this.state.minters.delete(account);
    }
    return { ok: true, value: true };
  }

  setMaxSupply(newMax: bigint): Result<boolean> {
    if (this.caller !== this.state.contractOwner) return { ok: false, value: false };
    if (newMax <= this.state.totalSupply) return { ok: false, value: false };
    this.state.maxSupply = newMax;
    return { ok: true, value: true };
  }
}

describe("ReviewTokenMock", () => {
  let contract: ReviewTokenMock;

  beforeEach(() => {
    contract = new ReviewTokenMock();
    contract.reset();
  });

  it("initializes successfully", () => {
    const result = contract.initialize("TestToken", "TTK", 8, 1000000n, 1000000000n);
    expect(result.ok).toBe(true);
    expect(contract.state.initialized).toBe(true);
    expect(contract.state.tokenName).toBe("TestToken");
    expect(contract.state.tokenSymbol).toBe("TTK");
    expect(contract.state.tokenDecimals).toBe(8);
    expect(contract.state.maxSupply).toBe(1000000000n);
    expect(contract.state.totalSupply).toBe(1000000n);
    expect(contract.getBalance("ST1PQHQKV0RJXZHJ1DI0J9M52099Y80RVH7A828AR").value).toBe(1000000n);
    expect(contract.hasRole("ST1PQHQKV0RJXZHJ1DI0J9M52099Y80RVH7A828AR", "admin").value).toBe(true);
    expect(contract.hasRole("ST1PQHQKV0RJXZHJ1DI0J9M52099Y80RVH7A828AR", "minter").value).toBe(true);
    expect(contract.hasRole("ST1PQHQKV0RJXZHJ1DI0J9M52099Y80RVH7A828AR", "pauser").value).toBe(true);
    expect(contract.state.minters.get("ST1PQHQKV0RJXZHJ1DI0J9M52099Y80RVH7A828AR")).toBe(true);
  });

  it("rejects initialization if already initialized", () => {
    contract.initialize("TestToken", "TTK", 8, 1000000n, 1000000000n);
    const result = contract.initialize("NewToken", "NTK", 6, 500000n, 500000000n);
    expect(result.ok).toBe(false);
  });

  it("rejects initialization by non-owner", () => {
    contract.caller = "ST2JHG361ZXG51H8EYP3MAXE8C8X4MCKG0D3HJ0V1";
    const result = contract.initialize("TestToken", "TTK", 8, 1000000n, 1000000000n);
    expect(result.ok).toBe(false);
  });

  it("transfers successfully", () => {
    contract.initialize("TestToken", "TTK", 6, 1000000n, 1000000000n);
    const result = contract.transfer(500n, "ST1PQHQKV0RJXZHJ1DI0J9M52099Y80RVH7A828AR", "ST2JHG361ZXG51H8EYP3MAXE8C8X4MCKG0D3HJ0V1");
    expect(result.ok).toBe(true);
    expect(contract.getBalance("ST1PQHQKV0RJXZHJ1DI0J9M52099Y80RVH7A828AR").value).toBe(1000000n - 500n);
    expect(contract.getBalance("ST2JHG361ZXG51H8EYP3MAXE8C8X4MCKG0D3HJ0V1").value).toBe(500n);
  });

  it("rejects transfer when paused", () => {
    contract.initialize("TestToken", "TTK", 6, 1000000n, 1000000000n);
    contract.pause();
    const result = contract.transfer(500n, "ST1PQHQKV0RJXZHJ1DI0J9M52099Y80RVH7A828AR", "ST2JHG361ZXG51H8EYP3MAXE8C8X4MCKG0D3HJ0V1");
    expect(result.ok).toBe(false);
  });

  it("approves successfully", () => {
    contract.initialize("TestToken", "TTK", 6, 1000000n, 1000000000n);
    const result = contract.approve("ST3PF13W7Z0RRM42A8VZRVJQDHp4uAXjyB6iZ25ZK", 1000n);
    expect(result.ok).toBe(true);
    expect(contract.getAllowance("ST1PQHQKV0RJXZHJ1DI0J9M52099Y80RVH7A828AR", "ST3PF13W7Z0RRM42A8VZRVJQDHp4uAXjyB6iZ25ZK").value).toBe(1000n);
  });

  it("transfers from successfully", () => {
    contract.initialize("TestToken", "TTK", 6, 1000000n, 1000000000n);
    contract.approve("ST3PF13W7Z0RRM42A8VZRVJQDHp4uAXjyB6iZ25ZK", 1000n);
    contract.caller = "ST3PF13W7Z0RRM42A8VZRVJQDHp4uAXjyB6iZ25ZK";
    const result = contract.transferFrom("ST1PQHQKV0RJXZHJ1DI0J9M52099Y80RVH7A828AR", "ST1SJ3DTE5DN7X54YDH5D64R3BCB6A2AG2ZQ8YPD5", 500n);
    expect(result.ok).toBe(true);
    expect(contract.getBalance("ST1PQHQKV0RJXZHJ1DI0J9M52099Y80RVH7A828AR").value).toBe(1000000n - 500n);
    expect(contract.getBalance("ST1SJ3DTE5DN7X54YDH5D64R3BCB6A2AG2ZQ8YPD5").value).toBe(500n);
    expect(contract.getAllowance("ST1PQHQKV0RJXZHJ1DI0J9M52099Y80RVH7A828AR", "ST3PF13W7Z0RRM42A8VZRVJQDHp4uAXjyB6iZ25ZK").value).toBe(500n);
  });

  it("mints successfully", () => {
    contract.initialize("TestToken", "TTK", 6, 1000000n, 1000000000n);
    const result = contract.mint(500n, "ST2JHG361ZXG51H8EYP3MAXE8C8X4MCKG0D3HJ0V1");
    expect(result.ok).toBe(true);
    expect(contract.state.totalSupply).toBe(1000000n + 500n);
    expect(contract.getBalance("ST2JHG361ZXG51H8EYP3MAXE8C8X4MCKG0D3HJ0V1").value).toBe(500n);
  });

  it("rejects mint by non-minter", () => {
    contract.initialize("TestToken", "TTK", 6, 1000000n, 1000000000n);
    contract.caller = "ST2JHG361ZXG51H8EYP3MAXE8C8X4MCKG0D3HJ0V1";
    const result = contract.mint(500n, "ST3PF13W7Z0RRM42A8VZRVJQDHp4uAXjyB6iZ25ZK");
    expect(result.ok).toBe(false);
  });

  it("burns successfully", () => {
    contract.initialize("TestToken", "TTK", 6, 1000000n, 1000000000n);
    const result = contract.burn(500n);
    expect(result.ok).toBe(true);
    expect(contract.state.totalSupply).toBe(1000000n - 500n);
    expect(contract.getBalance("ST1PQHQKV0RJXZHJ1DI0J9M52099Y80RVH7A828AR").value).toBe(1000000n - 500n);
  });

  it("pauses and unpauses successfully", () => {
    contract.initialize("TestToken", "TTK", 6, 1000000n, 1000000000n);
    let result = contract.pause();
    expect(result.ok).toBe(true);
    expect(contract.state.paused).toBe(true);
    result = contract.unpause();
    expect(result.ok).toBe(true);
    expect(contract.state.paused).toBe(false);
  });

  it("blacklists successfully", () => {
    contract.initialize("TestToken", "TTK", 6, 1000000n, 1000000000n);
    const result = contract.blacklist("ST2JHG361ZXG51H8EYP3MAXE8C8X4MCKG0D3HJ0V1", true);
    expect(result.ok).toBe(true);
    expect(contract.isBlacklisted("ST2JHG361ZXG51H8EYP3MAXE8C8X4MCKG0D3HJ0V1").value).toBe(true);
  });

  it("sets uri successfully", () => {
    contract.initialize("TestToken", "TTK", 6, 1000000n, 1000000000n);
    const result = contract.setUri("https://newuri.com");
    expect(result.ok).toBe(true);
    expect(contract.getTokenUri().value).toBe("https://newuri.com");
  });

  it("freezes metadata successfully", () => {
    contract.initialize("TestToken", "TTK", 6, 1000000n, 1000000000n);
    const result = contract.freezeMetadata();
    expect(result.ok).toBe(true);
    expect(contract.state.metadataFrozen).toBe(true);
  });

  it("grants and revokes role successfully", () => {
    contract.initialize("TestToken", "TTK", 6, 1000000n, 1000000000n);
    let result = contract.grantRole("ST2JHG361ZXG51H8EYP3MAXE8C8X4MCKG0D3HJ0V1", "minter");
    expect(result.ok).toBe(true);
    expect(contract.hasRole("ST2JHG361ZXG51H8EYP3MAXE8C8X4MCKG0D3HJ0V1", "minter").value).toBe(true);
    expect(contract.state.minters.get("ST2JHG361ZXG51H8EYP3MAXE8C8X4MCKG0D3HJ0V1")).toBe(true);
    result = contract.revokeRole("ST2JHG361ZXG51H8EYP3MAXE8C8X4MCKG0D3HJ0V1", "minter");
    expect(result.ok).toBe(true);
    expect(contract.hasRole("ST2JHG361ZXG51H8EYP3MAXE8C8X4MCKG0D3HJ0V1", "minter").value).toBe(false);
    expect(contract.state.minters.has("ST2JHG361ZXG51H8EYP3MAXE8C8X4MCKG0D3HJ0V1")).toBe(false);
  });

  it("sets max supply successfully", () => {
    contract.initialize("TestToken", "TTK", 6, 1000000n, 1000000000n);
    const result = contract.setMaxSupply(2000000000n);
    expect(result.ok).toBe(true);
    expect(contract.state.maxSupply).toBe(2000000000n);
  });

  it("rejects mint exceeding max supply", () => {
    contract.initialize("TestToken", "TTK", 6, 1000000n, 1000000n);
    const result = contract.mint(1n, "ST2JHG361ZXG51H8EYP3MAXE8C8X4MCKG0D3HJ0V1");
    expect(result.ok).toBe(false);
  });

  it("rejects grant role to max minters exceeded", () => {
    contract.initialize("TestToken", "TTK", 6, 1000000n, 1000000000n);
    contract.state.maxMinters = 1;
    const result = contract.grantRole("ST2JHG361ZXG51H8EYP3MAXE8C8X4MCKG0D3HJ0V1", "minter");
    expect(result.ok).toBe(false);
  });
});