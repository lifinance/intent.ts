import { describe, expect, it } from "bun:test";
import { bytesToHex, sha256, toBytes } from "viem";
import fixture from "../../../tests/vectors/stellarClientOrder.json";
import { stellarStrkeyToBytes32 } from "../../helpers/stellar";
import type { StandardStellar } from "../../types";
import {
  STELLAR_MAINNET_CHAIN_ID,
  STELLAR_TESTNET_CHAIN_ID,
} from "../../constants";
import { Intent } from "../create";
import {
  inputSettlerForStellar,
  outputSettlerForStellar,
} from "../helpers/shared";
import type { CoreToken, IntentDeps } from "../../index";
import { orderToIntent } from "../fromOrder";
import {
  StandardStellarIntent,
  computeStandardStellarId,
  encodeStellarMandateOutput,
  encodeStellarOrder,
  encodeStellarSolves,
  stellarOrderId,
} from "./standard.stellar";

const word = (last: string) => `0x${last.padStart(64, "0")}` as const;

// Decoded from intent-soroban fixtures/client-order.json.
const fixtureOrder = (): StandardStellar => ({
  user: stellarStrkeyToBytes32(
    "GAAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQDZ7H",
  ),
  nonce: 7n,
  originChainId: 5461068n,
  fillDeadline: 200,
  expires: 300,
  inputOracle: stellarStrkeyToBytes32(
    "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHK3M",
  ),
  inputs: [
    [
      BigInt(
        stellarStrkeyToBytes32(
          "CDYZSQTM5DF3VHQAHC5VEOL4JFORKO7E6JIK3RQ2QHJIDVJTTLPDSYIQ",
        ),
      ),
      150n,
    ],
  ],
  outputs: [
    {
      amount: 100n,
      callbackData: "0x",
      chainId: 5461068n,
      context: "0x01",
      oracle: word("03"),
      recipient: word("05"),
      settler: `0x${"38".repeat(32)}`,
      token:
        "0xf199426ce8cbba9e0038bb52397c495d153be4f250adc61a81d281d5339ade39",
    },
  ],
});

describe("Stellar order encoding", () => {
  it("matches the intent-soroban client vector byte for byte", () => {
    expect(bytesToHex(encodeStellarOrder(fixtureOrder()))).toBe(
      `0x${fixture.order_xdr}`,
    );
  });

  it("encodes an input amount as Int128Parts, high word first", () => {
    const order = fixtureOrder();
    order.inputs = [[order.inputs[0]![0], (1n << 64n) + 5n]];
    // ScVal type 10 (i128), hi = 1, lo = 5.
    expect(bytesToHex(encodeStellarOrder(order))).toContain(
      "0000000a00000000000000010000000000000005",
    );
  });

  it("derives the escrow's order id", () => {
    expect(
      stellarOrderId(
        `0x${fixture.network_id}`,
        stellarStrkeyToBytes32(fixture.escrow),
        fixtureOrder(),
      ),
    ).toBe(`0x${fixture.order_id}`);
  });

  it("encodes JSON-rehydrated orders identically", () => {
    const rehydrated = JSON.parse(
      JSON.stringify(fixtureOrder(), (_, v) =>
        typeof v === "bigint" ? v.toString() : v,
      ),
    );
    expect(bytesToHex(encodeStellarOrder(rehydrated))).toBe(
      `0x${fixture.order_xdr}`,
    );
  });

  it("binds mainnet ids to the Stellar mainnet network id", () => {
    const escrow = stellarStrkeyToBytes32(fixture.escrow);
    const order = {
      ...fixtureOrder(),
      originChainId: STELLAR_MAINNET_CHAIN_ID,
    };
    // sha256("Public Global Stellar Network ; September 2015")
    expect(computeStandardStellarId(escrow, order)).toBe(
      stellarOrderId(
        "0x7ac33997544e3175d266bd022439b22cdb16508c01163f26e5cb2a3e1045a979",
        escrow,
        order,
      ),
    );
    expect(() => computeStandardStellarId(escrow, fixtureOrder())).toThrow(
      "Unsupported Stellar chain id: 5461068",
    );
  });

  it("binds testnet order ids to the testnet passphrase", () => {
    const escrow = stellarStrkeyToBytes32(fixture.escrow);
    const order = {
      ...fixtureOrder(),
      originChainId: STELLAR_TESTNET_CHAIN_ID,
    };
    expect(computeStandardStellarId(escrow, order)).toBe(
      stellarOrderId(
        sha256(toBytes("Test SDF Network ; September 2015")),
        escrow,
        order,
      ),
    );
    expect(computeStandardStellarId(escrow, order)).not.toBe(
      stellarOrderId(
        sha256(toBytes("Public Global Stellar Network ; September 2015")),
        escrow,
        order,
      ),
    );
  });

  it("counts each odd-length hex field as whole bytes", () => {
    const order = fixtureOrder();
    const output = { ...order.outputs[0]!, callbackData: "0xf" as const };
    const encodeWithContext = (context: `0x${string}`) =>
      encodeStellarOrder({ ...order, outputs: [{ ...output, context }] });

    expect(() => encodeWithContext(`0xf${"00".repeat(2046)}`)).not.toThrow();
    expect(() => encodeWithContext(`0xf${"00".repeat(2047)}`)).toThrow(
      "callbackData and context exceed 2048 bytes together",
    );
  });

  it("rejects orders the escrow would reject", () => {
    const order = fixtureOrder();
    expect(() => encodeStellarOrder({ ...order, inputs: [] })).toThrow(
      "1 to 4 inputs",
    );
    expect(() =>
      encodeStellarOrder({
        ...order,
        outputs: Array(5).fill(order.outputs[0]),
      }),
    ).toThrow("1 to 4 outputs");
    expect(() => encodeStellarOrder({ ...order, expires: 2 ** 32 })).toThrow(
      "expires exceeds u32 max",
    );
    expect(() =>
      encodeStellarOrder({ ...order, inputs: [[order.inputs[0]![0], 0n]] }),
    ).toThrow("Input amount must be in 1..2^127-1");
    expect(() =>
      encodeStellarOrder({
        ...order,
        inputs: [[order.inputs[0]![0], 2n ** 127n]],
      }),
    ).toThrow("Input amount must be in 1..2^127-1");
    expect(() =>
      encodeStellarOrder({
        ...order,
        outputs: [
          {
            ...order.outputs[0]!,
            callbackData: `0x${"00".repeat(1024)}`,
            context: `0x${"00".repeat(1025)}`,
          },
        ],
      }),
    ).toThrow("callbackData and context exceed 2048 bytes together");
    expect(() =>
      encodeStellarOrder({
        ...order,
        outputs: [
          {
            ...order.outputs[0]!,
            callbackData: `0x${"00".repeat(1024)}`,
            context: `0x${"00".repeat(1024)}`,
          },
        ],
      }),
    ).not.toThrow();
    expect(() =>
      encodeStellarOrder({
        ...order,
        outputs: [{ ...order.outputs[0]!, recipient: "0x05" }],
      }),
    ).toThrow("output recipient must be exactly 32 bytes");
  });
});

describe("encodeStellarMandateOutput", () => {
  it("is not bound by the escrow's order limit", () => {
    // The settler takes an output the escrow would not admit in an order.
    const output = {
      ...fixtureOrder().outputs[0]!,
      context: `0x${"00".repeat(2049)}` as const,
    };
    expect(() => encodeStellarMandateOutput(output)).not.toThrow();
    expect(() =>
      encodeStellarMandateOutput({
        ...output,
        context: `0x${"00".repeat(65536)}`,
      }),
    ).toThrow("context exceeds 65535 bytes");
  });
});

describe("encodeStellarSolves", () => {
  it("encodes a Vec of Solve maps", () => {
    const solver = word("aa");
    expect(bytesToHex(encodeStellarSolves([{ solver, timestamp: 7 }]))).toBe(
      `0x${[
        "00000010" + "00000001" + "00000001", // Vec, 1 item
        "00000011" + "00000001" + "00000002", // Map, 2 entries
        "0000000f" + "00000006" + "736f6c766572" + "0000", // "solver"
        "0000000d" + "00000020" + solver.slice(2), // Bytes(32)
        "0000000f" + "00000009" + "74696d657374616d70" + "000000", // "timestamp"
        "00000003" + "00000007", // U32(7)
      ].join("")}`,
    );
  });
});

describe("orderToIntent", () => {
  it("returns a StandardStellarIntent for the stellar namespace", () => {
    const escrow = stellarStrkeyToBytes32(fixture.escrow);
    const order = {
      ...fixtureOrder(),
      originChainId: STELLAR_MAINNET_CHAIN_ID,
    };
    const intent = orderToIntent({
      namespace: "stellar",
      inputSettler: escrow,
      order,
    });
    expect(intent).toBeInstanceOf(StandardStellarIntent);
    expect(intent.inputChains()).toEqual([STELLAR_MAINNET_CHAIN_ID]);
    expect(intent.orderId()).toBe(computeStandardStellarId(escrow, order));
  });
});

describe("explicit Stellar deployments", () => {
  // Synthetic contract ids, not deployment records.
  const inputEscrow = `0x${"12".repeat(32)}` as const;
  const outputSettler = `0x${"34".repeat(32)}` as const;
  const stellarToken: CoreToken = {
    address: word("02"),
    name: "USDC",
    chainId: STELLAR_TESTNET_CHAIN_ID,
    decimals: 7,
    chainNamespace: "stellar",
  };
  const evmToken: CoreToken = {
    address: "0x1111111111111111111111111111111111111111",
    name: "USDC",
    chainId: 84532n,
    decimals: 6,
    chainNamespace: "eip155",
  };
  const deps: IntentDeps = {
    getOracle: (_, chainId) =>
      chainId === STELLAR_TESTNET_CHAIN_ID ? word("03") : evmToken.address,
    getStellarDeployment: (chainId) =>
      chainId === STELLAR_TESTNET_CHAIN_ID
        ? { inputEscrow, outputSettler }
        : undefined,
  };
  const options = {
    account: fixtureOrder().user,
    inputTokens: [{ token: stellarToken, amount: 10_000_000n }],
    outputTokens: [{ token: evmToken, amount: 1_000_000n }],
    outputRecipient: evmToken.address,
    lock: { type: "escrow" as const },
    verifier: "axelar",
  };

  it("uses the instance deployment for Stellar issuance and fails closed without one", () => {
    const intent = new Intent(options, deps).singlechain();
    expect(intent.inputSettler).toBe(inputEscrow);
    expect(intent.asOrder().inputs).toEqual([
      [BigInt(stellarToken.address), 10_000_000n],
    ]);
    expect(intent.asOrder().outputs[0]!.amount).toBe(1_000_000n);
    expect(intent.orderId()).toBe(
      computeStandardStellarId(inputEscrow, intent.asOrder()),
    );
    expect(() =>
      new Intent(options, { getOracle: deps.getOracle }).singlechain(),
    ).toThrow(`Unsupported Stellar chain id: ${STELLAR_TESTNET_CHAIN_ID}`);
  });

  it("overrides mainnet defaults locally without mutating them", () => {
    const defaultInput = inputSettlerForStellar(STELLAR_MAINNET_CHAIN_ID);
    const defaultOutput = outputSettlerForStellar(STELLAR_MAINNET_CHAIN_ID);
    const resolve = () => ({ inputEscrow, outputSettler });
    expect(inputSettlerForStellar(STELLAR_MAINNET_CHAIN_ID, resolve)).toBe(
      inputEscrow,
    );
    expect(outputSettlerForStellar(STELLAR_MAINNET_CHAIN_ID, resolve)).toBe(
      outputSettler,
    );
    expect(inputSettlerForStellar(STELLAR_MAINNET_CHAIN_ID)).toBe(defaultInput);
    expect(outputSettlerForStellar(STELLAR_MAINNET_CHAIN_ID)).toBe(
      defaultOutput,
    );
    expect(
      inputSettlerForStellar(STELLAR_MAINNET_CHAIN_ID, () => undefined),
    ).toBe(defaultInput);
  });
});
