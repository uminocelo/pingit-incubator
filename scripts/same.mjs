// Checks that Pingit and the Incubator draw the same pinmons and learn the
// same elements: node scripts/same.mjs ../pingit
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { eggs, picture } from "../card.mjs";
import { pinmonGenes } from "../pinmon-core/index.mjs";

const pingit = resolve(process.argv[2] ?? "../pingit");
const load = (name) => import(pathToFileURL(resolve(pingit, name)));
const pin = (folder) =>
  execFileSync("git", ["-C", folder, "rev-parse", "HEAD:pinmon-core"], {
    encoding: "utf8",
  });
assert.equal(
  pin(resolve(import.meta.dirname, "..")),
  pin(pingit),
  "Both must use the same commit of pinmon-core",
);

const { pinmonLook } = await load("sharing.mjs");
const { createLanguageRanker } = await load("evolution/progression.mjs");
const core = await load("pinmon-core/index.mjs");
const json = (file) => JSON.parse(readFileSync(file, "utf8"));
const rank = createLanguageRanker(
  json(resolve(pingit, "evolution/languages.json")),
);
const table = json(new URL("../languages.json", import.meta.url));
const linguist = json(resolve(pingit, "evolution/linguist.json"));
assert.equal(Object.keys(table).length, linguist.programming.length);
for (const [label, row] of Object.entries(table)) {
  const [{ name, paradigms }] = rank({ [label]: 1 });
  assert.deepEqual(row, { name, paradigms }, label);
}
for (let i = 1; i <= 300; i++) {
  const person = { id: i * 7919, created: 1.21e12 + i * 1e9 };
  const element = pinmonGenes.elements[1 + (i % 5)];
  const origin = { ...person, hatched: true, elements: [element] };
  for (const pose of ["idle", "jump"])
    assert.equal(
      picture({ ...person, element }, pose),
      pinmonLook.of(0, { origin }, pose),
    );
  const genes = core.pinmonGenes.create(origin);
  assert.deepEqual(
    eggs(person),
    [0, 1, 2, 3].map((n) => core.pinmonPicture.egg(genes, n)),
  );
}
console.log("Pingit and the Incubator draw the same 300 pinmons and eggs");
