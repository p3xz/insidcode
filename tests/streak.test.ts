/**
 * Unit tests for streak calculation edge cases in src/lib/streak.ts.
 */

import assert from "node:assert";
import { calculateStreak, getTodayDateString } from "../src/lib/streak";

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split("T")[0];
}

const today = getTodayDateString();
const yesterday = addDays(today, -1);
const twoDaysAgo = addDays(today, -2);
const tomorrow = addDays(today, 1);
const nextWeek = addDays(today, 7);

// No previous active date starts a streak at 1
assert.deepStrictEqual(calculateStreak(0, 0, undefined), {
  currentStreak: 1,
  longestStreak: 1,
  lastActiveDate: today,
});

// Same day preserves streak
assert.deepStrictEqual(calculateStreak(4, 10, today), {
  currentStreak: 4,
  longestStreak: 10,
  lastActiveDate: today,
});

// Yesterday increments streak and updates longestStreak
assert.deepStrictEqual(calculateStreak(4, 4, yesterday), {
  currentStreak: 5,
  longestStreak: 5,
  lastActiveDate: today,
});

// Missed day resets currentStreak to 1 while keeping longestStreak
assert.deepStrictEqual(calculateStreak(4, 10, twoDaysAgo), {
  currentStreak: 1,
  longestStreak: 10,
  lastActiveDate: today,
});

// Future date (tomorrow) must not increment or reset streak
assert.deepStrictEqual(calculateStreak(4, 10, tomorrow), {
  currentStreak: 4,
  longestStreak: 10,
  lastActiveDate: tomorrow,
});

// Future date (next week) must not increment or reset streak
assert.deepStrictEqual(calculateStreak(4, 10, nextWeek), {
  currentStreak: 4,
  longestStreak: 10,
  lastActiveDate: nextWeek,
});

console.log("streak.test.ts passed");
