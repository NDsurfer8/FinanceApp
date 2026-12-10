#!/usr/bin/env node
// Median, p95 and p99 of Quick add, from the function's own log lines.
//
//   gcloud logging read 'jsonPayload.message=~"^quick_add_"' \
//     --project vectorfi-888 --freshness 7d --limit 5000 --format json \
//     | node scripts/quick-add-latency.js
//
// The lines hold timings and token counts only (see index.js).
let input = "";
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const rows = JSON.parse(input || "[]").map((row) => row.jsonPayload || {});
  const named = (name) => rows.filter((row) => row.message === name);
  const at = (values, share) => {
    if (values.length === 0) return "–";
    const sorted = [...values].sort((a, b) => a - b);
    return Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(share * sorted.length) - 1)]);
  };
  const line = (label, values) =>
    console.log(
      `${label.padEnd(34)} n=${String(values.length).padEnd(5)} p50=${at(values, 0.5)}  p95=${at(values, 0.95)}  p99=${at(values, 0.99)}`
    );
  const pick = (list, key) => list.map((row) => row[key]).filter(Number.isFinite);

  const metrics = named("quick_add_metrics");
  const warm = metrics.filter((row) => !row.cold);
  const cold = metrics.filter((row) => row.cold);
  console.log("Milliseconds");
  line("Whole wait on the phone", pick(named("quick_add_client"), "totalMs"));
  line("In the function, already awake", pick(warm, "totalMs"));
  line("In the function, just woken", pick(cold, "totalMs"));
  line("  allowance check", pick(metrics, "quotaMs"));
  line("  model", pick(metrics, "openaiMs"));
  line("  model, typed notes", pick(metrics.filter((row) => !row.hasImage), "openaiMs"));
  line("  model, photos", pick(metrics.filter((row) => row.hasImage), "openaiMs"));
  line("  reading the reply", pick(metrics, "parseMs"));
  line("Start-up after loading", pick([...cold, ...named("quick_add_warm").filter((row) => row.cold)], "startupMs"));
  console.log("\nTokens per request");
  line("Input", pick(metrics, "inputTokens"));
  line("  of which cached", pick(metrics, "cachedTokens"));
  line("Output", pick(metrics, "outputTokens"));
  line("  of which reasoning", pick(metrics, "reasoningTokens"));
  const costs = pick(metrics, "costUsd");
  const sum = costs.reduce((total, value) => total + value, 0);
  console.log(
    costs.length
      ? `\nCost: $${(sum / costs.length).toFixed(5)} a request on average, $${sum.toFixed(2)} in all (${costs.length} requests)`
      : "\nCost: not logged yet (fill in PRICE_PER_MILLION in index.js)"
  );
  console.log(
    `\nRequests: ${metrics.length} read, ${cold.length} of them on a function just woken, ` +
      `${named("quick_add_duplicate").length} duplicates answered without the model, ` +
      `${named("quick_add_failed").length} failed, ${named("quick_add_warm").length} warm-ups`
  );
});
