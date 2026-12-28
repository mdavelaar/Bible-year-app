import { PLAN_ENTRIES, PLAN_ISSUES, PLAN_YEAR } from "../src/lib/plan";
import { esvPassageQuery, readingEsvUrl } from "../src/lib/reference";
import {
  defaultSchedule,
  originalPlanMatchesDefaultSchedule,
  scheduleEntries,
  shiftRemainingToDate,
} from "../src/lib/schedule";

const errors = PLAN_ISSUES.filter((issue) => issue.level === "error");
const notes = PLAN_ISSUES.filter((issue) => issue.level === "note");

console.log(`Plan year ${PLAN_YEAR}`);
console.log(`Entries: ${PLAN_ENTRIES.length}`);
console.log(`Days covered: ${PLAN_ENTRIES.reduce((sum, entry) => sum + entry.dates.length, 0)}`);
console.log(`Weekends: ${PLAN_ENTRIES.filter((entry) => entry.kind === "weekend").length}`);

const samples = [
  "2027-01-01",
  "2027-01-02",
  "2027-01-20",
  "2027-05-01",
  "2027-06-08",
  "2027-06-09",
  "2027-07-31",
  "2027-08-01",
  "2027-10-21",
  "2027-10-30",
  "2027-12-03",
  "2027-12-11",
  "2027-12-31",
];
for (const date of samples) {
  const entry = PLAN_ENTRIES.find((item) => item.dates.includes(date));
  if (!entry) {
    console.log(`MISSING ${date}`);
    continue;
  }
  console.log(`${date} -> ${entry.label}: ${entry.ot.label} | ${entry.nt.label}`);
}

if (notes.length) {
  console.log("\nNotes:");
  for (const note of notes) console.log(`- ${note.message}`);
}

const linkErrors: string[] = [];
for (const entry of PLAN_ENTRIES) {
  for (const reading of [entry.ot, entry.nt]) {
    const url = readingEsvUrl(reading.query);
    const passage = esvPassageQuery(reading.query);
    if (!url.startsWith("https://www.esv.org/verses/") || !url.endsWith("/")) {
      linkErrors.push(`${entry.id} ${reading.track}: unexpected ESV URL ${url}`);
    }
    if (/[0-9][ab]\b/i.test(passage)) {
      linkErrors.push(`${entry.id} ${reading.track}: partial verse left in ${passage}`);
    }
    if (decodeURIComponent(url.slice("https://www.esv.org/verses/".length, -1)) !== passage) {
      linkErrors.push(`${entry.id} ${reading.track}: URL does not round-trip ${passage}`);
    }
  }
}

if (linkErrors.length) {
  console.log(`\n${linkErrors.length} ESV link issue(s):`);
  for (const error of linkErrors.slice(0, 40)) console.log(`- ${error}`);
  process.exit(1);
}

const partials = PLAN_ENTRIES.flatMap((entry) =>
  [entry.ot, entry.nt].filter((reading) => /[0-9][ab]\b/i.test(reading.query)),
);
console.log(`\nESV links: ${PLAN_ENTRIES.length * 2}`);
for (const reading of partials) {
  console.log(`Partial ${reading.label} -> ${readingEsvUrl(reading.query)}`);
}

if (errors.length) {
  console.log(`\n${errors.length} issue(s):`);
  for (const error of errors.slice(0, 80)) console.log(`- ${error.message}`);
  if (errors.length > 80) console.log(`... ${errors.length - 80} more`);
  process.exit(1);
}

console.log("\nEvery day of 2027 is covered once, and both tracks run continuously.");

const scheduleErrors: string[] = [];
if (!originalPlanMatchesDefaultSchedule()) {
  scheduleErrors.push("Default start date 2027-01-01 does not match the original Tabletalk dates.");
}

const sundayStart = scheduleEntries(PLAN_ENTRIES, defaultSchedule("2027-01-03"));
if (sundayStart[0]?.kind !== "day" || sundayStart[0]?.startDate !== "2027-01-03" || sundayStart[0]?.endDate !== "2027-01-03") {
  scheduleErrors.push("A Sunday start date should give that Sunday a single reading.");
}
if (sundayStart[1]?.startDate !== "2027-01-04") {
  scheduleErrors.push("After a Sunday start, Monday should begin the next reading.");
}

const saturdayStart = scheduleEntries(PLAN_ENTRIES, defaultSchedule("2027-01-02"));
if (saturdayStart[0]?.kind !== "weekend" || saturdayStart[0]?.dates.join(",") !== "2027-01-02,2027-01-03") {
  scheduleErrors.push("A Saturday start date should keep Saturday and Sunday as one weekend reading.");
}

const shifted = shiftRemainingToDate(
  defaultSchedule(),
  PLAN_ENTRIES,
  { "2027-01-01": { ot: true, nt: true } },
  "2027-01-06",
);
const shiftedEntries = scheduleEntries(PLAN_ENTRIES, shifted);
if (shiftedEntries[0]?.startDate !== "2027-01-01") {
  scheduleErrors.push("Shifting remaining readings should leave completed earlier entries on their original dates.");
}
if (shiftedEntries[1]?.startDate !== "2027-01-06") {
  scheduleErrors.push("Shifting remaining readings should place the first incomplete entry on the target date.");
}

if (scheduleErrors.length) {
  console.log(`\n${scheduleErrors.length} schedule issue(s):`);
  for (const error of scheduleErrors) console.log(`- ${error}`);
  process.exit(1);
}

console.log("Dynamic schedule preserves weekends and matches the 2027 Tabletalk dates by default.");
