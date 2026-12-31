# zTribe Chain Config

Public, versioned EVM chain registry for zTribe Chat/Web and Indexer.

- One JSON file per chain (explicit mainnet/testnet environment), all validated with one schema/contract.
- `blockTimeMs` is the nominal interval in milliseconds for duration estimates. Block heights determine voting eligibility. BSC uses the [Fermi target](https://docs.bnbchain.org/announce/fermi-bsc/).
- Addresses, oracle feeds and token icon IDs are registered once per chain.
- `tokens` only identifies assets; registration or an icon does **not** grant payment, Reserve display or USD valuation rights.
- `payments.directAssets`, `reserve.displayAssets` and `valuation` are separate, explicit policies.
- Native currency is not an ERC-20. Current Tribe Token and Quote Token are dynamic and must be validated against trusted protocol data by each consumer.
- Newly configured chains must explicitly enable capabilities; unknown/disabled chains and assets fail closed for payment. Testnet symbols are not proof of real USD value.
- Do not store RPC keys, database secrets, environment-specific deployments, or private configuration here.
- Consumers must pin a commit/tag version; never fetch GitHub main at runtime.

## Quick start

```sh
npm test
```

Usage:

```js
import { getChainConfig, listChainConfigs, getTokenByAddress, isDirectPaymentAsset } from "@ztribe/chain-config";
const chain = getChainConfig(56);
const asset = getTokenByAddress(56, "0x55d398326f99059ff775485246999027b3197955");
const allowed = isDirectPaymentAsset(56, asset?.address);
```

For a new EVM chain, default all capabilities to false until protocol and indexer verification. Add one `chains/<network>.json`, run `npm run generate` to rebuild the import-free registry, and run validation/tests. The generated registry is checked in CI. Chain deployment, wallet support and Indexer adapters must be verified separately before any product capability is enabled.

## Testnet Quote prices

41 of the 45 BSC test Quotes deployed in [this batch](https://testnet.bscscan.com/tx/0x66a1467d90012128a81475edad3df262273f253de13c809c1cf6da6b2bf79936) have explicit `priceReference` entries in `chains/bsc-testnet.json`. Each points to a chain ID and a registry key in `chains/bsc-mainnet.json`. Keys are uppercase. Symbols preserve the spelling returned by each contract.

```js
import { getPriceReference } from "@ztribe/chain-config";
const market = getPriceReference(97, "0xcc39ef12d989e0c5d737fd1fd39dfd36585fbac5");
// market.chainId === 56, market.key === "SOL"
// market.address === "0x570a5d26f7765ecb712c0924e4de545b89fd43df"
```

Use the returned chain ID and address to look up a reference market. Keep balances and amounts keyed by the original chain and address. An unmapped asset or disabled valuation returns `null`. Never infer a mapping from a symbol. The registry supplies no live price, redemption guarantee or dollar peg. These references leave payment and Reserve policies unchanged.
