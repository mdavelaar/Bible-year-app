import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PLAN_ENTRIES, PLAN_YEAR } from "../src/lib/plan";

type ReminderReading = {
  title: string;
  ot: string;
  nt: string;
  kind: "day" | "weekend";
};

const readings: Record<string, ReminderReading> = {};

for (const entry of PLAN_ENTRIES) {
  for (const date of entry.dates) {
    readings[date] = {
      title: entry.label,
      ot: entry.ot.label,
      nt: entry.nt.label,
      kind: entry.kind,
    };
  }
}

const outDir = path.resolve("push-worker/src");
mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, "readings-2027.json");
writeFileSync(
  outFile,
  `${JSON.stringify({ year: PLAN_YEAR, readings }, null, 2)}\n`,
);
console.log(`Wrote ${Object.keys(readings).length} dates to ${outFile}`);
