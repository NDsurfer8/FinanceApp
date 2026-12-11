#!/usr/bin/env node
// Asks the REAL model the phrases in cases.json and scores its answers.
//
// What is tested where:
//   - functions/test/        the function around the model, with a stand-in
//                            model: sign-in, limits, order of steps.
//   - tests/quickAddRules    the app's own decisions (is this bill already
//                            in the budget?), with hand-written answers.
//   - this script            the model itself, with the same model name,
//                            instructions and answer shape the function
//                            uses (all three come from ../prompt.js).
// Only this script says anything about how well the model understands
// people. It is not part of `npm test`: it needs a key, uses the network
// and costs money (one small request per phrase).
//
//   cd functions
//   OPENAI_API_KEY=... node eval/run.js            all phrases
//   OPENAI_API_KEY=... node eval/run.js en-rent    only ids containing this
//
// The key is read from the environment and never printed or stored.
const fs = require("node:fs");
const path = require("node:path");
const OpenAI = require("openai");
const { MODEL, ENTRY_SCHEMA, SYSTEM_PROMPT, userText } = require("../prompt");

const set = JSON.parse(fs.readFileSync(path.join(__dirname, "cases.json"), "utf8"));
const filter = process.argv[2] || "";
const CONCURRENCY = 4;

const ask = async (client, text) => {
  const context = JSON.stringify({
    today: set.today,
    currency: set.currency,
    expense_categories: set.expense_categories,
    income_categories: set.income_categories,
    estimate_calories: false,
  });
  const completion = await client.chat.completions.create({
    model: MODEL,
    reasoning_effort: "low",
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: [{ type: "text", text: userText(context, text) }] },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: "budget_entries", strict: true, schema: ENTRY_SCHEMA },
    },
  });
  const message = completion.choices[0]?.message;
  if (!message || message.refusal || !message.content) return { items: [], usage: completion.usage };
  return { items: JSON.parse(message.content).items || [], usage: completion.usage };
};

const cents = (value) => Math.round(Number(value) * 100);
const brief = (item) =>
  `${item.type} ${item.amount} ${item.repeats}${item.date ? ` ${item.date}` : ""}`;

/** Every expected item must be matched by a different returned item. */
const problemsIn = (expected, got) => {
  const left = [...got];
  const problems = [];
  for (const want of expected) {
    const at = left.findIndex(
      (item) =>
        item.type === want.type &&
        cents(item.amount) === cents(want.amount) &&
        item.repeats === want.repeats &&
        (!want.date || item.date === want.date)
    );
    if (at < 0) problems.push(`missing: ${brief(want)}`);
    else left.splice(at, 1);
  }
  for (const extra of left) problems.push(`not expected: ${brief(extra)}`);
  return problems;
};

const inBatches = async (list, work) => {
  const results = [];
  for (let start = 0; start < list.length; start += CONCURRENCY) {
    results.push(...(await Promise.all(list.slice(start, start + CONCURRENCY).map(work))));
  }
  return results;
};

const main = async () => {
  if (!process.env.OPENAI_API_KEY) {
    console.error("Set OPENAI_API_KEY to run this against the real model.");
    process.exit(2);
  }
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 60000, maxRetries: 1 });
  const cases = set.cases.filter((item) => item.id.includes(filter));
  const gaps = set.gaps.filter((item) => item.id.includes(filter));
  console.log(`Model ${MODEL}, ${cases.length} phrases scored, ${gaps.length} known gaps shown.\n`);

  let tokens = 0;
  // Printed as each answer arrives, so a slow run shows it is moving.
  const show = ({ one, items, problems }) => {
    const lines = [`${problems.length ? "FAIL" : "ok  "} ${one.id}  "${one.text}"`];
    if (problems.length) {
      for (const problem of problems) lines.push(`       ${problem}`);
      lines.push(`       got: ${items.map(brief).join(" | ") || "(nothing)"}`);
    }
    console.log(lines.join("\n"));
  };
  const results = await inBatches(cases, async (one) => {
    let result;
    try {
      const { items, usage } = await ask(client, one.text);
      tokens += usage?.total_tokens || 0;
      result = { one, items, problems: problemsIn(one.expect, items) };
    } catch (error) {
      result = { one, items: [], problems: [`request failed: ${error?.status || error?.name}`] };
    }
    show(result);
    return result;
  });

  const failed = results.filter((result) => result.problems.length > 0);

  if (gaps.length) console.log("\nKnown gaps (not scored):");
  for (const gap of gaps) {
    try {
      const { items, usage } = await ask(client, gap.text);
      tokens += usage?.total_tokens || 0;
      console.log(`     ${gap.id}  "${gap.text}"\n       got: ${items.map(brief).join(" | ") || "(nothing)"}\n       ${gap.why}`);
    } catch (error) {
      console.log(`     ${gap.id}  request failed: ${error?.status || error?.name}`);
    }
  }

  const byLanguage = {};
  for (const { one, problems } of results) {
    const row = (byLanguage[one.lang] ||= { ok: 0, all: 0 });
    row.all += 1;
    if (!problems.length) row.ok += 1;
  }
  console.log(`\n${results.length - failed.length} of ${results.length} understood as expected.`);
  console.log(Object.entries(byLanguage).map(([lang, row]) => `${lang} ${row.ok}/${row.all}`).join("  "));
  console.log(`Tokens used: ${tokens}`);
  process.exit(failed.length ? 1 : 0);
};

main();
