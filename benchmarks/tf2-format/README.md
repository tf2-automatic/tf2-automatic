# tf2-format

Benchmarks for comparing the [@tf2-automatic/tf2-format](../../libs/tf2-format/) library against other libraries.

## Prerequisites

Do these steps before you run a benchmark:

1. In the root of the repository, install the dependencies using `pnpm install`, and then build the library using `pnpm nx build tf2-format`.
2. In this directory, install the dependencies of the benchmarks using `pnpm install`.

## Item parsers

To run the Econ, TF2, or Bptf parser benchmarks, use the following command `pnpm ts-node <econ/tf2-gc/tf2-api/bptf>-parser.ts <item-service-url>` where you replace `<item-service-url>` with the URL of the item-service. Run the item-service on port 3003, because the scripts always use this port to look up spells and strange parts.

You also need to create a file called `<econ/tf2-gc/tf2-api/bptf>-data.json` with the econ or tf2 items for the benchmark. The `tf2-gc` benchmark is an exception, because it reads `tf2-data.json`.

There are some things to consider with the benchmark:

- node-tf2-item-format uses a separate schema, but if you use the newest version of [node-tf2-static-schema](https://github.com/danocmx/node-tf2-static-schema) and also have the newest version stored in the item-service, then it is comparable.
- The outputs of the different libraries are not the same, but they are comparable.
- The performance of the tf2-format library depends on the event loop because it uses promises. The benchmark is the best-case performance for the given list of items.
- The cache becomes populated by the initial sample. This means that the results do not consider the time to fetch the schema values from the item-service.

## Compare the parsers

These scripts are not benchmarks. They parse the same inventory from two sources, and make sure that the output is the same for each item.

| Script | Compares | Files |
|---|---|---|
| `compare-tf2-gc-and-econ.ts` | Steam Community and `node-tf2` | `econ-data.json` and `tf2-data.json` |
| `compare-tf2-api-and-econ.ts` | Steam Community and the TF2 API | `econ-edgecases-data.json` and `tf2-api-data.json` |

1. Get the inventory of one account from both sources at the same time, and save each list of items as JSON in the files from the table. Both files must contain the same items.
2. Run the item-service on port 3003.
3. Run the script, for example `pnpm ts-node compare-tf2-gc-and-econ.ts http://localhost:3003`.

If all items are equal, the script prints nothing. If an item is different, the script prints `Not equal` and both versions of the item, and then stops.

## SKU parser

This benchmark compares the SKU parsing performance of [@tf2autobot/tf2-sku](https://github.com/tf2autobot/node-tf2-sku) and [tf2-item-format](https://github.com/danocmx/node-tf2-item-format).

Run the benchmark using `pnpm ts-node sku.ts`.
