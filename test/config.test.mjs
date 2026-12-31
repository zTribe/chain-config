import test from "node:test";
import assert from "node:assert/strict";
import { validatePriceReferences } from "../validate.mjs";
import { getPriceReference, getChainConfig, requireChainConfig, getTokenByKey, getTokenByAddress, getWrappedNative,
  getOracle, getPaymentPolicy, listChainConfigs, isDirectPaymentAsset, isReserveDisplayAsset, validateChainConfig } from "../index.mjs";

const USDT56 = "0x55d398326f99059ff775485246999027b3197955";
const USDT97 = "0x337610d27c682e347c9cd60bd4b3b107c9d34ddd";
test("BSC mainnet and testnet independently resolve assets", () => {
  assert.equal(getChainConfig(56).slug, "bsc-mainnet");
  assert.equal(getChainConfig(97).slug, "bsc-testnet");
  assert.equal(getChainConfig(8453), null);
  assert.throws(()=>requireChainConfig(8453), /Unsupported chain/);
  assert.equal(getTokenByAddress(56,USDT56)?.key,"USDT");
  assert.equal(getTokenByAddress(97,USDT56), null);
  assert.equal(getTokenByAddress(97,USDT97)?.key,"USDT");
  assert.equal(getWrappedNative(97).address.toLowerCase(),"0xae13d989dac2f0debff460ac112a837c89baa7cd");
  assert.equal(getOracle(56,"BNB_USD").adapter,"chainlink-aggregator-v3");
});
test("icons do not imply direct payment or Reserve display permission", () => {
  const btc = getTokenByKey(56,"BTCB");
  assert.equal(btc.icon,"btc");
  assert.equal(isDirectPaymentAsset(56,btc.address),false);
  assert.equal(isReserveDisplayAsset(56,btc.address),false);
  assert.equal(isDirectPaymentAsset(56,USDT56),true);
  assert.equal(isReserveDisplayAsset(56,USDT56),true);
  assert.equal(isDirectPaymentAsset(56,"0x0000000000000000000000000000000000000001"),false);
  assert.equal(isDirectPaymentAsset(97,USDT56),false);
  assert.equal(isDirectPaymentAsset(97,getTokenByKey(97,"USDT_FAUCET").address),false);
});
test("policy always swaps unrecognized fixed assets to chain wrapped native", () => {
  for(const chainId of [56,97]) {
    const policy=getPaymentPolicy(chainId);
    assert.equal(policy.fallbackSwapAsset,"WBNB");
    assert.ok(policy.directAssets.includes("WBNB"));
  }
});
test("reject unsafe or misconfigured policies and duplicate assets", () => {
  const clone=()=>structuredClone(getChainConfig(56));
  const duplicate=clone();duplicate.tokens.FAKE={...duplicate.tokens.USDT};
  assert.throws(()=>validateChainConfig(duplicate),/duplicate token address/);
  const unknown=clone();unknown.payments.directAssets.push("MISSING");
  assert.throws(()=>validateChainConfig(unknown),/unknown token key/);
  const fake=clone();fake.tokens.USDT.address="0x0000000000000000000000000000000000000000";
  assert.throws(()=>validateChainConfig(fake),/nonzero/);
  const testnet=structuredClone(getChainConfig(97));testnet.valuation.stablecoinCandidates.push("USDT");
  assert.throws(()=>validateChainConfig(testnet),/testnet assets/);
});

test("configuration is immutable and reserved property names are not assets", () => {
  const original = getChainConfig(56).tokens.USDT.address;
  assert.equal(Object.isFrozen(getChainConfig(56).tokens.USDT), true);
  assert.throws(() => { getChainConfig(56).tokens.USDT.address = "0x0000000000000000000000000000000000000001"; }, TypeError);
  assert.equal(getChainConfig(56).tokens.USDT.address, original);
  assert.equal(getTokenByKey(56, "__proto__"), null);
  assert.equal(getTokenByKey(56, "constructor"), null);
});

test("features for newly configured networks are explicit and fail closed", () => {
  const disabled = structuredClone(getChainConfig(56));
  disabled.capabilities.payments = false;
  disabled.capabilities.reserve = false;
  validateChainConfig(disabled);
  assert.throws(() => validateChainConfig({...disabled,capabilities:{payments:"true",reserve:false,valuation:true}}), /capability flags/);
  assert.throws(() => validateChainConfig({...disabled,capabilities:{payments:false,reserve:false}}), /missing: valuation/);
});

test("all registered chains can be enumerated without mutable references", () => {
  assert.deepEqual(listChainConfigs().map(x => x.chainId).sort((a,b)=>a-b), [56,97]);
  assert.equal(Object.isFrozen(listChainConfigs()[0]), true);
});

test("environment is explicitly typed, independent from chain name", () => {
  assert.equal(getChainConfig(56).environment, "mainnet");
  assert.equal(getChainConfig(97).environment, "testnet");
  const copied = structuredClone(getChainConfig(97));
  copied.environment = "staging";
  assert.throws(() => validateChainConfig(copied), /network environment/);
});

test("every network requires a positive integer block interval in milliseconds", () => {
  for (const id of [56, 97]) {
    const chain = requireChainConfig(id);
    assert.equal(chain.blockTimeMs, 450);
    const { blockTimeMs, ...missing } = chain;
    assert.throws(() => validateChainConfig(missing), /blockTimeMs/);
    for (const invalid of [0, -1, 0.45, "450", NaN, 2 ** 53]) {
      assert.throws(() => validateChainConfig({ ...chain, blockTimeMs: invalid }), /blockTimeMs/);
    }
  }
});

test("41 BSC test quotes resolve by address to distinct mainnet assets without new permissions", () => {
  const quotes = Object.entries(getChainConfig(97).tokens).filter(([, t]) => t.priceReference);
  assert.equal(quotes.length, 41);
  const targets = new Set();
  for (const [key, token] of quotes) {
    const ref = getPriceReference("97", token.address);
    assert.deepEqual(ref, {chainId: 56, ...getTokenByKey(56, key)});
    assert.equal(token.decimals, ref.decimals);
    assert.equal(Object.isFrozen(token.priceReference), true);
    targets.add(ref.address.toLowerCase());
    for (const [id, address] of [[97, token.address], [56, ref.address]]) {
      assert.equal(isDirectPaymentAsset(id, address), false);
      assert.equal(isReserveDisplayAsset(id, address), false);
      assert.ok(!getChainConfig(id).valuation.stablecoinCandidates.includes(key));
    }
  }
  assert.equal(targets.size, 41);
  assert.equal(getChainConfig(97).valuation.assumeTestnetRealUsd, false);
});

test("price references preserve on-chain symbol case and never infer from a ticker", () => {
  const sol = "0xcc39ef12d989e0c5d737fd1fd39dfd36585fbac5";
  assert.equal(getPriceReference(97, sol).address, "0x570a5d26f7765ecb712c0924e4de545b89fd43df");
  assert.equal(getPriceReference(56, sol), null);
  assert.equal(getPriceReference(97, USDT97), null);
  assert.equal(getPriceReference(97, "SOL"), null);
  assert.equal(getPriceReference(56, getTokenByKey(56, "SOL").address), null);
  const xaut = getTokenByKey(97, "XAUT");
  assert.equal(xaut.symbol, "XAUT");
  const target = getPriceReference(97, xaut.address);
  assert.equal(target.symbol, "XAUt");
  assert.equal(target.decimals, 6);
  assert.equal(getTokenByKey(97, "WTCENTX").symbol, "wTCENTx");
});

test("reject malformed, circular and unresolved price references", () => {
  const main = structuredClone(getChainConfig(56));
  const testnet = structuredClone(getChainConfig(97));
  main.tokens.SOL.priceReference = {chainId: 97, asset: "SOL"};
  assert.throws(() => validateChainConfig(main), /testnet priceReference/);
  for (const bad of [null, {}, {chainId: 97, asset: "SOL"}, {chainId: "56", asset: "SOL"},
      {chainId: 56, asset: "constructor"}, {chainId: 56, asset: "SOL", price: 1}]) {
    testnet.tokens.SOL.priceReference = bad;
    assert.throws(() => validateChainConfig(testnet), /priceReference/);
  }
  const registry = new Map([[56, getChainConfig(56)], [97, testnet]]);
  for (const bad of [{chainId: 56, asset: "MISSING"}, {chainId: 999, asset: "SOL"}]) {
    testnet.tokens.SOL.priceReference = bad;
    validateChainConfig(testnet);
    assert.throws(() => validatePriceReferences(registry), /unknown mainnet priceReference/);
  }
  registry.set(999, {...testnet, chainId: 999});
  assert.throws(() => validatePriceReferences(registry), /unknown mainnet priceReference/);
});

test("excluded BSC quotes are absent from both networks", () => {
  for (const key of ["WBANKCX", "WXIAOX", "WPOPMTX", "AWDH"]) {
    for (const chainId of [56, 97]) assert.equal(getTokenByKey(chainId, key), null);
  }
});
