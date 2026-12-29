# SKUs

A SKU is a short text that identifies a type of TF2 item, for example `5021;6` for a Mann Co. Supply Crate Key. [marketplace.tf](https://marketplace.tf) was the first to use this format, as far as we know. [prices.tf](https://prices.tf) and [tf2autobot](https://github.com/tf2autobot/tf2autobot) also use it.

## Usage

```ts
import { SKU, RequiredItemAttributes } from '@tf2-automatic/tf2-format';
import assert from 'assert';

// A Mann Co. Supply Crate Key represented as a string
const sku = '5021;6';

// Parse the string into the common item representation
const item: RequiredItemAttributes = SKU.fromString(sku);

// Or create the string representation again
assert(sku === SKU.fromObject(item));
```

A SKU starts with the defindex and the quality. The other attributes can be in any order.

The `SKU` class does not validate the SKU. If the SKU is not valid, `fromString` does not throw an error, but the item can have wrong values. If you parse input from users, make sure that the item exists before you use it.

## Benchmarks

The [benchmark](../../../../../benchmarks/tf2-format/) compares this library with [node-tf2-item-format](https://github.com/danocmx/node-tf2-item-format) version [5.9.27](https://github.com/danocmx/node-tf2-item-format/releases/tag/v5.9.27) and [@tf2autobot/node-tf2-sku](https://github.com/tf2autobot/node-tf2-sku) version [2.0.4](https://github.com/TF2Autobot/node-tf2-sku/releases/tag/v2.0.4). It ran on an AMD Ryzen 9 7950X with 4x16GB DDR5-6000 CL30-38-38-96, using Ubuntu 24.04 with kernel 6.11.0.

```
@tf2-automatic/tf2-format (short) x 32,976,951 ops/sec ±1.54% (89 runs sampled)
tf2-item-format (short) x 27,810,896 ops/sec ±1.08% (92 runs sampled)
@tf2autobot/tf2-sku (short) x 1,067,726 ops/sec ±1.17% (93 runs sampled)
@tf2-automatic/tf2-format (long) x 16,458,223 ops/sec ±0.72% (97 runs sampled)
tf2-item-format (long) x 7,374,172 ops/sec ±0.77% (94 runs sampled)
@tf2autobot/tf2-sku (long) x 967,170 ops/sec ±1.27% (93 runs sampled)
```

This library is about 20% faster than the fastest alternative for short SKUs, and more than 2 times faster for long SKUs.

The short SKU is `5021;6`, which is a Mann Co. Supply Crate Key. The long SKU is `205;11;u702;w5;pk279;kt-3`, which is a Strange Professional Killstreak Isotope Frozen Aurora Rocket Launcher (Battle Scarred).
