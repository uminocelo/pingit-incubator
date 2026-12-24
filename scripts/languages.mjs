// Copies what the pinmon needs from Pingit's language catalog:
// node scripts/languages.mjs ../pingit
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const pingit = resolve(process.argv[2] ?? "../pingit");
const read = (name) =>
  JSON.parse(readFileSync(resolve(pingit, "evolution", name), "utf8"));
const { createLanguageRanker } = await import(
  pathToFileURL(resolve(pingit, "evolution/progression.mjs"))
);
const rank = createLanguageRanker(read("languages.json"));
const table = {};
for (const label of read("linguist.json").programming.toSorted()) {
  const [{ name, paradigms }] = rank({ [label]: 1 });
  table[label.toLowerCase()] = { name, paradigms };
}
writeFileSync(
  new URL("../languages.json", import.meta.url),
  JSON.stringify(table, null, 1) + "\n",
);
console.log(Object.keys(table).length + " languages");
