import assert from "node:assert/strict";
import { test } from "node:test";
import { activeParams, licenceOf } from "../scripts/catalog.mjs";
import { AGENT_MODEL, STARTERS } from "./catalog.ts";
import models from "./models.json" with { type: "json" };

// The start of each licence as its maker wrote it. Getting one wrong means hosting a model we may not.
test("licences that forbid hosting are never taken for permissive ones", () => {
  const refused = (text: string) => assert((licenceOf(text) as { why?: string } | undefined)?.why, text);
  refused("Mistral Ecosystem Open-Weight License. This license is a modified version of the MIT License. Permission is hereby granted, free of charge");
  refused("Qwen Community License 1.0 Copyright (c) 2026 Qwen Permission is hereby granted, free of charge");
  refused("Creative Commons Attribution-NonCommercial 4.0 International");
  refused("cc-by-nc-4.0");
  refused("A modified MIT License: products with over 100 million monthly active users must ask first. Permission is hereby granted, free of charge");
  assert.equal(licenceOf("Some licence nobody has read"), undefined);
  assert.equal(licenceOf("Apache License Version 2.0, January 2004"), "Apache 2.0");
  assert.equal(licenceOf("MIT License. Permission is hereby granted, free of charge"), "MIT");
  assert.equal(licenceOf("LLAMA 3.3 COMMUNITY LICENSE AGREEMENT"), "Llama Community");
});

test("active size of a mixture of experts matches what the maker states", () => {
  // Qwen3 235B: 94 layers, 8 of 128 experts per token, stated as 22B active
  const active = activeParams(235_000, { layers: 94, experts: 128, used: 8, hidden: 4096, expertHidden: 1536 });
  assert(Math.abs(active - 22_000) < 1_000, String(active));
  assert.equal(activeParams(8_000, {} as never), 8_000);
});

test("the catalogue has the starter models, no doubles, and sane sizes", () => {
  assert.equal(new Set(models.map((m) => m.id)).size, models.length);
  for (const { id } of [...STARTERS, { id: AGENT_MODEL }]) assert(models.some((m) => m.id === id && m.licence === "Apache 2.0"), id);
  for (const m of models) assert(m.params > 0 && m.active > 0 && m.active <= m.params && m.gb > 0 && m.licence, m.id);
});
