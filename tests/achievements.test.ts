/**
 * Unit tests for achievement unlock conditions in src/lib/achievements.ts.
 * Covers just-missed and just-met boundaries for all 13 SYSTEM_ACHIEVEMENTS
 * plus notification creation and deduplication without requiring a live DB.
 */

import assert from "node:assert";
import {
  SYSTEM_ACHIEVEMENTS,
  checkAndAwardAchievements,
} from "../src/lib/achievements";
import { Notification } from "../src/models/Notification";
import { Question } from "../src/models/Question";
import type { IUser } from "../src/types";

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${(err as Error).message}`);
    failed += 1;
  }
}

interface NotificationPayload {
  userId: string;
  title: string;
  message: string;
  type: string;
  read: boolean;
  link: string;
}

interface StubControls {
  countFilters: Array<Record<string, unknown>>;
  findOneFilters: Array<Record<string, unknown>>;
  createdNotifications: NotificationPayload[];
}

function makeUser(overrides: Partial<IUser> = {}): IUser {
  const now = new Date("2026-01-01T00:00:00.000Z");
  return {
    _id: "user_test_1",
    username: "tester",
    usernameNormalized: "tester",
    displayName: "Tester",
    provider: "credentials",
    providerAccountId: "cred_user_test_1",
    role: "user",
    xp: 0,
    currentStreak: 0,
    longestStreak: 0,
    solvedProblems: [],
    attemptedProblems: [],
    totalSubmissions: 0,
    acceptedSubmissions: 0,
    leaderboardVisible: true,
    isBanned: false,
    onboardingCompleted: true,
    privacyPolicyAccepted: true,
    termsAccepted: true,
    createdAt: now,
    updatedAt: now,
    save: async function (this: IUser) {
      return this;
    },
    ...overrides,
  };
}

function makeSolvedProblems(count: number): string[] {
  return Array.from({ length: count }, (_, i) => String(i + 1).padStart(3, "0"));
}

async function withStubbedModels<T>(
  options: {
    phaseTotals?: Record<number, number>;
    phaseSolved?: Record<number, number>;
    existingNotificationTitles?: string[];
  },
  fn: (controls: StubControls) => Promise<T>
): Promise<T> {
  const controls: StubControls = {
    countFilters: [],
    findOneFilters: [],
    createdNotifications: [],
  };

  const originalCountDocuments = Question.countDocuments;
  const originalFindOne = Notification.findOne;
  const originalCreate = Notification.create;

  const existingTitles = new Set(options.existingNotificationTitles ?? []);

  Question.countDocuments = (async (filter?: Record<string, unknown>) => {
    const query = filter ?? {};
    controls.countFilters.push(query);
    const phase = typeof query.phase === "number" ? query.phase : -1;
    if ("problemId" in query) {
      return options.phaseSolved?.[phase] ?? 0;
    }
    return options.phaseTotals?.[phase] ?? 0;
  }) as unknown as typeof Question.countDocuments;

  Notification.findOne = (async (filter?: Record<string, unknown>) => {
    const query = filter ?? {};
    controls.findOneFilters.push(query);
    const title = typeof query.title === "string" ? query.title : "";
    if (existingTitles.has(title)) {
      return { title };
    }
    return null;
  }) as unknown as typeof Notification.findOne;

  Notification.create = (async (payload: NotificationPayload) => {
    controls.createdNotifications.push(payload);
    return payload;
  }) as unknown as typeof Notification.create;

  try {
    return await fn(controls);
  } finally {
    Question.countDocuments = originalCountDocuments;
    Notification.findOne = originalFindOne;
    Notification.create = originalCreate;
  }
}

async function runTests() {
  const unlockedKeys = new Set<string>();

  console.log("\n--- Suite 1: Solve Count Milestones ---");

  const solveCases = [
    { key: "first_solve", missed: 0, met: 1, priorKeys: [] },
    { key: "ten_solves", missed: 9, met: 10, priorKeys: ["first_solve"] },
    {
      key: "fifty_solves",
      missed: 49,
      met: 50,
      priorKeys: ["first_solve", "ten_solves"],
    },
    {
      key: "hundred_solves",
      missed: 99,
      met: 100,
      priorKeys: ["first_solve", "ten_solves", "fifty_solves"],
    },
  ] as const;

  for (const sc of solveCases) {
    await test(`${sc.key}: just missed (${sc.missed}) vs just met (${sc.met})`, async () => {
      const missedUser = makeUser({ solvedProblems: makeSolvedProblems(sc.missed) });
      const missedResult = await withStubbedModels({}, () =>
        checkAndAwardAchievements(missedUser, "Easy", 0)
      );
      assert.strictEqual(
        missedResult.includes(sc.key),
        false,
        `${sc.key} must not unlock at ${sc.missed} solves`
      );
      assert.deepStrictEqual(missedResult, [...sc.priorKeys]);

      const metUser = makeUser({ solvedProblems: makeSolvedProblems(sc.met) });
      const metResult = await withStubbedModels({}, () =>
        checkAndAwardAchievements(metUser, "Easy", 0)
      );
      assert.deepStrictEqual(metResult, [...sc.priorKeys, sc.key]);
      unlockedKeys.add(sc.key);
    });
  }

  console.log("\n--- Suite 2: Streak Milestones ---");

  const streakCases = [
    { key: "streak_7", missed: 6, met: 7, priorKeys: [] },
    { key: "streak_30", missed: 29, met: 30, priorKeys: ["streak_7"] },
  ] as const;

  for (const sc of streakCases) {
    await test(`${sc.key}: just missed (${sc.missed}) vs just met (${sc.met})`, async () => {
      const missedUser = makeUser({ currentStreak: sc.missed });
      const missedResult = await withStubbedModels({}, () =>
        checkAndAwardAchievements(missedUser, "Easy", 0)
      );
      assert.strictEqual(
        missedResult.includes(sc.key),
        false,
        `${sc.key} must not unlock at streak ${sc.missed}`
      );
      assert.deepStrictEqual(missedResult, [...sc.priorKeys]);

      const metUser = makeUser({ currentStreak: sc.met });
      const metResult = await withStubbedModels({}, () =>
        checkAndAwardAchievements(metUser, "Easy", 0)
      );
      assert.deepStrictEqual(metResult, [...sc.priorKeys, sc.key]);
      unlockedKeys.add(sc.key);
    });
  }

  console.log("\n--- Suite 3: Hard Difficulty Milestone ---");

  await test("first_hard: misses non-Hard difficulties and lowercase 'hard', unlocks on 'Hard'", async () => {
    const user = makeUser();
    for (const diff of ["Very Easy", "Easy", "Medium", "hard"]) {
      const res = await withStubbedModels({}, () =>
        checkAndAwardAchievements(user, diff, 0)
      );
      assert.strictEqual(
        res.includes("first_hard"),
        false,
        `first_hard must not unlock for difficulty "${diff}"`
      );
    }

    const metResult = await withStubbedModels({}, () =>
      checkAndAwardAchievements(user, "Hard", 0)
    );
    assert.deepStrictEqual(metResult, ["first_hard"]);
    unlockedKeys.add("first_hard");
  });

  console.log("\n--- Suite 4: Phase Completion Milestones (Phases 1-6) ---");

  for (let phase = 1; phase <= 6; phase += 1) {
    const expectedKey = `phase_${phase}_complete`;
    await test(`${expectedKey}: just missed (4/5) vs just met (5/5)`, async () => {
      const user = makeUser({ solvedProblems: ["001", "002", "003", "004"] });

      const missedResult = await withStubbedModels(
        { phaseTotals: { [phase]: 5 }, phaseSolved: { [phase]: 4 } },
        async (controls) => {
          const result = await checkAndAwardAchievements(user, "Easy", phase);
          assert.deepStrictEqual(controls.countFilters, [
            { phase, isPublished: true },
            {
              phase,
              problemId: { $in: user.solvedProblems },
              isPublished: true,
            },
          ]);
          return result;
        }
      );
      assert.strictEqual(
        missedResult.includes(expectedKey),
        false,
        `${expectedKey} must not unlock with 4/5 solved`
      );

      const metUser = makeUser({
        solvedProblems: ["001", "002", "003", "004", "005"],
      });
      const metResult = await withStubbedModels(
        { phaseTotals: { [phase]: 5 }, phaseSolved: { [phase]: 5 } },
        async (controls) => {
          const result = await checkAndAwardAchievements(metUser, "Easy", phase);
          assert.deepStrictEqual(controls.countFilters, [
            { phase, isPublished: true },
            {
              phase,
              problemId: { $in: metUser.solvedProblems },
              isPublished: true,
            },
          ]);
          return result;
        }
      );
      assert.ok(
        metResult.includes(expectedKey),
        `${expectedKey} must unlock with 5/5 solved`
      );
      unlockedKeys.add(expectedKey);
    });
  }

  await test("phase completion skips unlock and second query when phase has 0 published questions", async () => {
    const user = makeUser({ solvedProblems: ["001"] });
    const result = await withStubbedModels(
      { phaseTotals: { 1: 0 }, phaseSolved: { 1: 0 } },
      async (controls) => {
        const res = await checkAndAwardAchievements(user, "Easy", 1);
        assert.strictEqual(controls.countFilters.length, 1);
        return res;
      }
    );
    assert.strictEqual(result.includes("phase_1_complete"), false);
  });

  await test("out-of-range phases (0 and 7) do not unlock or query Question.countDocuments", async () => {
    const user = makeUser();
    for (const phase of [0, 7]) {
      const result = await withStubbedModels({}, async (controls) => {
        const res = await checkAndAwardAchievements(user, "Easy", phase);
        assert.strictEqual(
          controls.countFilters.length,
          0,
          `Phase ${phase} must not query Question.countDocuments`
        );
        return res;
      });
      assert.deepStrictEqual(result, []);
    }
  });

  console.log("\n--- Suite 5: Notifications & Full Coverage Check ---");

  await test("creates notification with expected payload when not already present", async () => {
    const user = makeUser({
      _id: "u_notif_1",
      username: "alice",
      solvedProblems: ["001"],
    });
    const firstSolve = SYSTEM_ACHIEVEMENTS.find((a) => a.key === "first_solve");
    assert.ok(firstSolve);

    await withStubbedModels({}, async (controls) => {
      const res = await checkAndAwardAchievements(user, "Easy", 0);
      assert.deepStrictEqual(res, ["first_solve"]);
      assert.strictEqual(controls.findOneFilters.length, 1);
      assert.deepStrictEqual(controls.createdNotifications, [
        {
          userId: "u_notif_1",
          title: `Achievement Unlocked: ${firstSolve.title}`,
          message: firstSolve.description,
          type: "achievement",
          read: false,
          link: "/profile/alice",
        },
      ]);
    });
  });

  await test("skips Notification.create when matching achievement notification already exists", async () => {
    const user = makeUser({
      _id: "u_notif_2",
      username: "bob",
      solvedProblems: ["001"],
    });
    const firstSolve = SYSTEM_ACHIEVEMENTS.find((a) => a.key === "first_solve");
    assert.ok(firstSolve);

    await withStubbedModels(
      {
        existingNotificationTitles: [
          `Achievement Unlocked: ${firstSolve.title}`,
        ],
      },
      async (controls) => {
        const res = await checkAndAwardAchievements(user, "Easy", 0);
        assert.deepStrictEqual(res, ["first_solve"]);
        assert.strictEqual(controls.findOneFilters.length, 1);
        assert.strictEqual(controls.createdNotifications.length, 0);
      }
    );
  });

  await test("every SYSTEM_ACHIEVEMENTS key was exercised and unlocked", () => {
    const allKeys = SYSTEM_ACHIEVEMENTS.map((a) => a.key);
    assert.strictEqual(allKeys.length, 13);
    for (const key of allKeys) {
      assert.ok(
        unlockedKeys.has(key),
        `Missing boundary unlock coverage for achievement "${key}"`
      );
    }
  });

  console.log("\n======================================================");
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log("======================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
