# tf2-format

A fast library to parse Team Fortress 2 items and convert them between different formats.

The library works by itself, so you can use it in any TypeScript or JavaScript project without the TF2 Automatic applications. You only need to give it the schema data, for example from the [item-service](../../apps/item-service) or from your own source.

## Why another library?

I created this library because the existing libraries have the same problems. Most of them are slow, use many hard-coded values, and need all data in memory. They also use different formats, so it is difficult to use them together.

This library converts all items to one common format. It gets the schema data through methods that you write, so you decide where the data comes from. It is faster than the alternatives, and it does not block the event loop of Node.js with heavy synchronous work. To compare the speed yourself, run the [benchmarks](../../benchmarks/tf2-format).

## Getting started

Install the library from [npm](https://www.npmjs.com/package/@tf2-automatic/tf2-format):

```sh
npm install @tf2-automatic/tf2-format
```

### Example

To parse items, you first define a schema. The parser uses it to look up information about the items. This example parses an item, converts it to a SKU (a short text that identifies the item), and converts the SKU back:

```ts
import {
  TF2ParserSchema,
  TF2APIParser,
  TF2APIItem,
  SKU,
  RequiredItemAttributes,
  InventoryItem,
  ItemsGameItem,
} from '@tf2-automatic/tf2-format';

// Example stores mapping keys to values

const items: Record<string, ItemsGameItem> = {
  // Mann Co. Supply Crate Key (defindex as string key)
  '5021': {
    name: 'Decoder Ring',
    attributes: {
      'always tradable': {
        attribute_class: 'always_tradable',
        value: '1',
      },
    },
    static_attrs: {
      'is commodity': '1',
    },
  },
};

const paint: Record<string, number> = {
  'e7b53b': 5037, // Australium Gold
  'b8383b': 5046, // Team Spirit (RED team hex color)
};

const parts: Record<string, number | null> = {
  '87': 6060, // Strange Part: Headshot Kills (87 is the kill eater id)
};

// Define the schema for the parser
const schema: TF2ParserSchema = {
  getItemsGameItemByDefindex: (defindex) => items[String(defindex)],
  fetchItemsGameItemByDefindex: (defindex) => Promise.resolve(items[String(defindex)]),
  getPaintByColor: (color) => paint[color],
  fetchPaintByColor: (color) => Promise.resolve(paint[color]),
  getStrangePartById: (id) => parts[id],
  fetchStrangePartById: (id) => Promise.resolve(parts[id]),
};

// Create a parser instance with the schema
const parser = new TF2APIParser(schema);

// Example TF2 API item (fill with actual data)
const item: TF2APIItem = { /* ... */ };

// Extract information without using the schema
const [extracted, context] = parser.extract(item);

// Parse the extracted data into common format using the schema
const parsed: InventoryItem = await parser.parse(extracted, context);

// Convert parsed item into string
const sku: string = SKU.fromObject(parsed);

// Convert string back into common format
const object: RequiredItemAttributes = SKU.fromString(sku);
```

## Main concepts

### Schemas

A schema is an object with the methods that the parsers use to look up information about TF2 items, for example the defindex of a paint. The library does not store or cache any data. You write the methods, so the data can come from memory, files, an API or a database.

For each type of information, there are two methods:

- A synchronous `get` method, for data that you already have in memory
- An asynchronous `fetch` method, for data that you must get from somewhere else

### Item parsing

There is one parser for each source of items:

- [EconParser](./src/lib/parsing/econ) for parsing [Steam economy](https://github.com/DoctorMcKay/node-steam-tradeoffer-manager/wiki/EconItem) items (inventories and trade offers).
- [TF2GCParser](./src/lib/parsing/tf2-gc) for parsing items from the [node-tf2](https://github.com/DoctorMckay/node-tf2) library.
- [TF2APIParser](./src/lib/parsing/tf2-api) for parsing items from the [GetPlayerItems API](https://wiki.teamfortress.com/wiki/WebAPI/GetPlayerItems).
- [BptfParser](./src/lib/parsing/bptf) for parsing items from [backpack.tf](https://next.backpack.tf/developer) listings.

See [item parsing](./src/lib/parsing/) for more information.

### SKU

A SKU is a short text that identifies a type of item, for example `5021;6` for a Mann Co. Supply Crate Key. Many trading bots and APIs use SKUs. See [SKUs](./src/lib/sku) for more information.

### Generating names

You can generate the name of an item from the common format. The names are almost the same as in the game. See [names](./src/lib/naming) for more information.
