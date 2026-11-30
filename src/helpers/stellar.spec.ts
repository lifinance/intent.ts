import { describe, expect, it } from "bun:test";
import fixture from "../../tests/vectors/stellarClientOrder.json";
import {
  bytes32ToStellarAccount,
  bytes32ToStellarContract,
  isStellarAccount,
  isStellarContract,
  stellarAddressCommitment,
  stellarStrkeyToBytes32,
} from "./stellar";

// Mainnet deployment of intent-soroban (contracts/DEPLOYMENTS.md).
const CONTRACTS: [string, `0x${string}`][] = [
  [
    "CB4OBW74NZMJIPEOXZJNK4UO3TWRVJWJOOJJF5X2KEY7UY65XRJLEVJZ",
    "0x78e0dbfc6e58943c8ebe52d5728edced1aa6c9739292f6fa5131fa63ddbc52b2",
  ],
  [
    "CBDNAMI75H7PWOHONMCNI5EPEMPA3FOFNX7MVI4QHPQR5JBLV6M2ZHYR",
    "0x46d0311fe9fefb38ee6b04d4748f231e0d95c56dfecaa3903be11ea42baf99ac",
  ],
];
const ACCOUNT = "GAAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQDZ7H";
const ACCOUNT_RAW = `0x${"01".repeat(32)}` as const;

describe("Stellar strkeys", () => {
  it("round-trips contract ids", () => {
    for (const [strkey, raw] of CONTRACTS) {
      expect(stellarStrkeyToBytes32(strkey)).toBe(raw);
      expect(bytes32ToStellarContract(raw)).toBe(strkey);
      expect(isStellarContract(strkey)).toBe(true);
      expect(isStellarAccount(strkey)).toBe(false);
    }
  });

  it("round-trips account keys", () => {
    expect(stellarStrkeyToBytes32(ACCOUNT)).toBe(ACCOUNT_RAW);
    expect(bytes32ToStellarAccount(ACCOUNT_RAW)).toBe(ACCOUNT);
    expect(isStellarAccount(ACCOUNT)).toBe(true);
    expect(isStellarContract(ACCOUNT)).toBe(false);
  });

  it("decodes the client-vector contract recipient", () => {
    expect(stellarStrkeyToBytes32(fixture.recipient)).toBe(
      `0x${fixture.recipient_raw}`,
    );
  });

  it("rejects a corrupted checksum", () => {
    const corrupted = `${ACCOUNT.slice(0, 55)}A`;
    expect(() => stellarStrkeyToBytes32(corrupted)).toThrow(
      "Invalid Stellar address",
    );
    expect(isStellarAccount(corrupted)).toBe(false);
  });

  it("rejects muxed accounts", () => {
    expect(() => stellarStrkeyToBytes32(fixture.muxed_recipient)).toThrow(
      "Invalid Stellar address",
    );
  });
});

describe("stellarAddressCommitment", () => {
  it("matches the intent-soroban client vector", () => {
    expect(stellarAddressCommitment(fixture.claimant)).toBe(
      `0x${fixture.claimant_commitment}`,
    );
  });

  it("commits a contract address as ScVal::Address(Contract)", () => {
    // Expected computed independently with @stellar/stellar-sdk:
    // keccak256("OIF.Stellar.Address.v1" ‖ Address.fromString(c).toScVal().toXDR()),
    // XDR = 0x00000012 ‖ 0x00000001 ‖ contractId.
    expect(stellarAddressCommitment(CONTRACTS[0]![0])).toBe(
      "0xe6c7e1f1859799cce990ed4cbc2114a74ee14aef525655a38d52ef9e2625d3fd",
    );
  });
});
