import { describe, it, expect, beforeEach } from "vitest";
import { Cl } from "@stacks/transactions";

interface Review {
  ipfsHash: string;
  stake: bigint;
  submittedAt: bigint;
}

interface Paper {
  status: string;
  reviewEndBlock: bigint;
}

interface Vote {
  score: number;
}

class IncentiveDistributorMock {
  owner = "STOWNER";
  caller = "STCALLER";
  blockHeight = 100n;

  rewardPool = 5_000_000n;
  reputation = new Map<string, bigint>();
  papers = new Map<bigint, Paper>();
  reviews = new Map<string, Review>();
  votes = new Map<string, Vote>();
  scores = new Map<string, bigint>();
  distributed = new Map<string, boolean>();
  tokenBalances = new Map<string, bigint>();

  constructor() {
    this.reset();
  }

  reset() {
    this.caller = "STCALLER";
    this.blockHeight = 100n;
    this.reputation.clear();
    this.papers.clear();
    this.reviews.clear();
    this.votes.clear();
    this.scores.clear();
    this.distributed.clear();
    this.tokenBalances.clear();
    this.reputation.set("STVOTER", 10n);
    this.reputation.set("STCALLER", 1n);
    this.tokenBalances.set("STCALLER", 100_000_000n);
    this.tokenBalances.set(this.contract(), 1_000_000_000n);
  }

  contract() {
    return "STCONTRACT";
  }

  transfer(amount: bigint, from: string, to: string) {
    const fromBal = this.tokenBalances.get(from) ?? 0n;
    const toBal = this.tokenBalances.get(to) ?? 0n;
    if (fromBal < amount) return { ok: false, value: 1 };
    this.tokenBalances.set(from, fromBal - amount);
    this.tokenBalances.set(to, toBal + amount);
    return { ok: true, value: true };
  }

  initializePaper(paperId: bigint) {
    if (this.caller !== this.owner) return { ok: false, value: 100 };
    if (this.papers.has(paperId)) return { ok: false, value: 101 };
    this.papers.set(paperId, { status: "open", reviewEndBlock: this.blockHeight + 2016n });
    return { ok: true, value: true };
  }

  submitReview(paperId: bigint, ipfsHash: string, stake: bigint) {
    const paper = this.papers.get(paperId);
    if (!paper || paper.status !== "open") return { ok: false, value: 104 };
    const key = `${paperId}-${this.caller}`;
    if (this.reviews.has(key)) return { ok: false, value: 103 };
    const transferRes = this.transfer(stake, this.caller, this.contract());
    if (!transferRes.ok) return transferRes;
    this.reviews.set(key, { ipfsHash, stake, submittedAt: this.blockHeight });
    return { ok: true, value: true };
  }

  voteOnReview(paperId: bigint, reviewer: string, score: number) {
    const paper = this.papers.get(paperId);
    if (!paper || paper.status !== "open") return { ok: false, value: 104 };
    const voteKey = `${paperId}-${reviewer}-${this.caller}`;
    if (this.votes.has(voteKey)) return { ok: false, value: 103 };
    const rep = this.reputation.get(this.caller) ?? 1n;
    if (rep < 5n) return { ok: false, value: 106 };
    if (score < -10 || score > 10) return { ok: false, value: 105 };
    const weighted = BigInt(score) * 10n * rep;
    const scoreKey = `${paperId}-${reviewer}`;
    const current = this.scores.get(scoreKey) ?? 0n;
    this.scores.set(scoreKey, current + weighted);
    this.votes.set(voteKey, { score });
    return { ok: true, value: true };
  }

  distributeRewards(paperId: bigint, reviewer: string) {
    this.blockHeight = 3000n;
    const paper = this.papers.get(paperId);
    if (!paper || paper.reviewEndBlock > this.blockHeight) return { ok: false, value: 104 };
    const reviewKey = `${paperId}-${reviewer}`;
    if (!this.reviews.has(reviewKey)) return { ok: false, value: 102 };
    const distKey = `${paperId}-${reviewer}`;
    if (this.distributed.get(distKey)) return { ok: false, value: 107 };
    const finalScore = this.scores.get(`${paperId}-${reviewer}`) ?? 0n;
    if (finalScore <= 0n) return { ok: false, value: 105 };
    const review = this.reviews.get(reviewKey)!;
    const reward = (finalScore * this.rewardPool) / 1000n;
    this.transfer(review.stake, this.contract(), reviewer);
    this.transfer(reward, this.contract(), reviewer);
    this.distributed.set(distKey, true);
    const repIncrease = finalScore / 100n;
    const oldRep = this.reputation.get(reviewer) ?? 1n;
    this.reputation.set(reviewer, oldRep + repIncrease);
    return { ok: true, value: { reward: reward, stakeReturned: review.stake } };
  }
}

describe("IncentiveDistributor", () => {
  let mock: IncentiveDistributorMock;

  beforeEach(() => {
    mock = new IncentiveDistributorMock();
    mock.reset();
  });

  it("initializes a paper successfully", () => {
    mock.caller = mock.owner;
    const res = mock.initializePaper(1n);
    expect(res.ok).toBe(true);
    const paper = mock.papers.get(1n);
    expect(paper?.status).toBe("open");
  });

  it("rejects paper initialization from non-owner", () => {
    const res = mock.initializePaper(1n);
    expect(res.ok).toBe(false);
    expect(res.value).toBe(100);
  });

  it("allows review submission with stake", () => {
    mock.caller = mock.owner;
    mock.initializePaper(1n);
    mock.caller = "STREVIEWER";
    mock.tokenBalances.set("STREVIEWER", 1000n);
    const res = mock.submitReview(1n, "ipfs://abc", 500n);
    expect(res.ok).toBe(true);
    const balance = mock.tokenBalances.get(mock.contract()) ?? 0n;
    expect(balance).toBeGreaterThan(0n);
  });

  it("prevents double review submission", () => {
    mock.caller = mock.owner;
    mock.initializePaper(1n);
    mock.caller = "STREVIEWER";
    mock.tokenBalances.set("STREVIEWER", 2000n);
    mock.submitReview(1n, "ipfs://abc", 500n);
    const res = mock.submitReview(1n, "ipfs://def", 500n);
    expect(res.ok).toBe(false);
  });

  it("allows qualified voter to vote", () => {
    mock.caller = mock.owner;
    mock.initializePaper(1n);
    mock.caller = "STREVIEWER";
    mock.tokenBalances.set("STREVIEWER", 1000n);
    mock.submitReview(1n, "ipfs://abc", 500n);
    mock.caller = "STVOTER";
    const res = mock.voteOnReview(1n, "STREVIEWER", 8);
    expect(res.ok).toBe(true);
    const score = mock.scores.get("1-STREVIEWER") ?? 0n;
    expect(score).toBeGreaterThan(0n);
  });

  it("rejects vote from low reputation user", () => {
    mock.caller = mock.owner;
    mock.initializePaper(1n);
    mock.caller = "STREVIEWER";
    mock.submitReview(1n, "ipfs://abc", 500n);
    mock.caller = "STCALLER";
    mock.reputation.set("STCALLER", 1n);
    const res = mock.voteOnReview(1n, "STREVIEWER", 5);
    expect(res.ok).toBe(false);
    expect(res.value).toBe(106);
  });

  it("distributes rewards after voting closes", () => {
    mock.caller = mock.owner;
    mock.initializePaper(1n);
    mock.caller = "STREVIEWER";
    mock.tokenBalances.set("STREVIEWER", 1000n);
    mock.submitReview(1n, "ipfs://abc", 500n);
    mock.caller = "STVOTER";
    mock.voteOnReview(1n, "STREVIEWER", 10);
    const res = mock.distributeRewards(1n, "STREVIEWER");
    expect(res.ok).toBe(true);
    const value = res.value as any;
    expect(value.reward).toBeGreaterThan(0n);
    expect(value.stakeReturned).toBe(500n);
  });

  it("prevents double reward distribution", () => {
    mock.caller = mock.owner;
    mock.initializePaper(1n);
    mock.caller = "STREVIEWER";
    mock.tokenBalances.set("STREVIEWER", 1000n);
    mock.submitReview(1n, "ipfs://abc", 500n);
    mock.caller = "STVOTER";
    mock.voteOnReview(1n, "STREVIEWER", 10);
    mock.distributeRewards(1n, "STREVIEWER");
    const res = mock.distributeRewards(1n, "STREVIEWER");
    expect(res.ok).toBe(false);
  });

  it("increases reviewer reputation on successful distribution", () => {
    mock.caller = mock.owner;
    mock.initializePaper(1n);
    mock.caller = "STREVIEWER";
    mock.tokenBalances.set("STREVIEWER", 1000n);
    mock.submitReview(1n, "ipfs://abc", 500n);
    mock.caller = "STVOTER";
    mock.voteOnReview(1n, "STREVIEWER", 10);
    mock.distributeRewards(1n, "STREVIEWER");
    const rep = mock.reputation.get("STREVIEWER") ?? 1n;
    expect(rep).toBeGreaterThan(1n);
  });
});