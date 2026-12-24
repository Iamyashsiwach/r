import assert from "node:assert/strict";
import { test } from "node:test";
import { costOf, FARM, gpusFor, MACHINES, machineFor, priceOf, speedFor } from "./pricing.ts";

// Tokens a second written per GPU under load: [size in GB, billions of active parameters, measured, source]
const MEASURED: [number, number, number, string][] = [
  [18, 3.3, 8425, "Qwen3-Coder-30B-A3B, vLLM, cloudrift.ai"],
  [16, 8, 8990, "Llama 8B distill, vLLM, databasemart.com"],
  [28, 14, 5160, "Qwen 14B distill, vLLM, databasemart.com"],
  [64, 32, 1655, "Qwen 32B distill, vLLM, databasemart.com"],
  [40, 70.6, 1031, "Llama 3.3 70B, vLLM, cloudrift.ai"],
  [40, 70.6, 1724, "Llama 3.3 70B, TensorRT-LLM, nvidia.github.io"],
  [404, 37.5, 2305, "DeepSeek R1, SGLang on B200, inferencex.semianalysis.com"],
  [130, 22, 5764, "Qwen3 235B, TensorRT-LLM on B200, nvidia.github.io"],
];

test("the speed estimate stays within a factor of two of every benchmark", () => {
  for (const [gb, active, measured, source] of MEASURED) {
    const ratio = speedFor({ gb, active: active * 1000, kind: "chat" }) / measured;
    assert(ratio > 0.5 && ratio < 2, `${source}: estimate is ${ratio.toFixed(2)} times the measurement`);
  }
});

test("a farm as busy as planned takes in what it spends, on both machines", () => {
  for (const model of [{ gb: 42.5, active: 70_600, kind: "chat" as const }, { gb: 780, active: 40_000, kind: "chat" as const }]) {
    const price = priceOf(model), { hour } = costOf(machineFor(model.gb));
    const millions = (speedFor(model) * 3600 * FARM.utilisation) / 1e6;
    const kept = millions * (price.in + price.out) * (1 - FARM.paymentFees);
    assert(kept >= hour && kept < hour * 1.12, `keeps $${kept.toFixed(2)} an hour, spends $${hour.toFixed(2)}`);
  }
});

test("models that don't fit on one small card go to the big machine", () => {
  assert.deepEqual([1, 80, 81, 400, 1561].map((gb) => [machineFor(gb) === MACHINES.big, gpusFor(gb)]), [[false, 1], [false, 1], [true, 1], [true, 4], [true, 16]]);
});
