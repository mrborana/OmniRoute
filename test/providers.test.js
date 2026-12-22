import test from "node:test";
import assert from "node:assert/strict";
import { selectProviders } from "../dist/providers.js";

test("selectProviders sorts by priority", () => {
  const providers = [
    { id: "b", name: "B", type: "openai", apiKey: "x", baseUrl: "https://b", model: "b", priority: 2 },
    { id: "a", name: "A", type: "openai", apiKey: "x", baseUrl: "https://a", model: "a", priority: 1 }
  ];
  assert.deepEqual(selectProviders(providers).map((provider) => provider.id), ["a", "b"]);
});

test("selectProviders selects an exact provider", () => {
  const providers = [
    { id: "a", name: "A", type: "openai", apiKey: "x", baseUrl: "https://a", model: "a", priority: 1 }
  ];
  assert.equal(selectProviders(providers, "a")[0].id, "a");
  assert.equal(selectProviders(providers, "missing").length, 0);
});
