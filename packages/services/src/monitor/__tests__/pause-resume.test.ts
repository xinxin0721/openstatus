import { beforeAll, describe, expect, test } from "bun:test";

import {
  SEEDED_WORKSPACE_FREE_ID,
  SEEDED_WORKSPACE_TEAM_ID,
} from "../../../test/fixtures";
import {
  expectAuditRow,
  loadSeededWorkspace,
  makeApiKeyCtx,
  makeUserCtx,
  readAuditLog,
  withTestTransaction,
} from "../../../test/helpers";
import type { ServiceContext } from "../../context";
import { ForbiddenError, NotFoundError } from "../../errors";
import { createMonitor } from "../create";
import { pauseMonitor, resumeMonitor } from "../pause";

const TEST_PREFIX = "svc-monitor-pause";

let teamCtx: ServiceContext;
let freeCtx: ServiceContext;

beforeAll(async () => {
  const team = await loadSeededWorkspace(SEEDED_WORKSPACE_TEAM_ID);
  const free = await loadSeededWorkspace(SEEDED_WORKSPACE_FREE_ID);
  teamCtx = makeUserCtx(team, { userId: 1 });
  freeCtx = makeUserCtx(free, { userId: 2 });
});

describe("pauseMonitor", () => {
  test("pauses an active monitor — changed: true + audit row", async () => {
    await withTestTransaction(async (tx) => {
      const ctx = { ...teamCtx, db: tx };
      const row = await createMonitor({
        ctx,
        input: {
          name: `${TEST_PREFIX}-pause-active`,
          jobType: "http",
          url: "https://example.com",
          method: "GET",
          headers: [],
          assertions: [],
          active: true,
        },
      });

      const result = await pauseMonitor({ ctx, input: { id: row.id } });
      expect(result.monitorId).toBe(row.id);
      expect(result.active).toBe(false);
      expect(result.changed).toBe(true);

      await expectAuditRow({
        workspaceId: teamCtx.workspace.id,
        action: "monitor.update",
        entityType: "monitor",
        entityId: row.id,
        db: tx,
      });
    });
  });

  test("pausing an already-paused monitor — changed: false, no audit row", async () => {
    await withTestTransaction(async (tx) => {
      const ctx = { ...teamCtx, db: tx };
      const row = await createMonitor({
        ctx,
        input: {
          name: `${TEST_PREFIX}-pause-idempotent`,
          jobType: "http",
          url: "https://example.com",
          method: "GET",
          headers: [],
          assertions: [],
          active: false,
        },
      });

      const result = await pauseMonitor({ ctx, input: { id: row.id } });
      expect(result.active).toBe(false);
      expect(result.changed).toBe(false);

      // emitAudit suppresses no-op rows: active didn't change, and the
      // only other diff is updatedAt which is in DIFF_IGNORE.
      const rows = await readAuditLog({
        workspaceId: teamCtx.workspace.id,
        entityType: "monitor",
        entityId: row.id,
        db: tx,
      });
      const updates = rows.filter((r) => r.action === "monitor.update");
      expect(updates).toHaveLength(0);
    });
  });

  test("rejects read-only actor", async () => {
    await withTestTransaction(async (tx) => {
      const ctx = {
        ...makeApiKeyCtx(teamCtx.workspace, {
          keyId: "k-pause-read",
          userId: 1,
          scopes: ["read"],
        }),
        db: tx,
      };
      await expect(
        pauseMonitor({ ctx, input: { id: 99999 } }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  test("cross-workspace pause throws NotFoundError", async () => {
    await withTestTransaction(async (tx) => {
      const row = await createMonitor({
        ctx: { ...teamCtx, db: tx },
        input: {
          name: `${TEST_PREFIX}-cross-ws-pause`,
          jobType: "http",
          url: "https://example.com",
          method: "GET",
          headers: [],
          assertions: [],
          active: true,
        },
      });
      await expect(
        pauseMonitor({ ctx: { ...freeCtx, db: tx }, input: { id: row.id } }),
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });
});

describe("resumeMonitor", () => {
  test("resumes a paused monitor — changed: true + audit row", async () => {
    await withTestTransaction(async (tx) => {
      const ctx = { ...teamCtx, db: tx };
      const row = await createMonitor({
        ctx,
        input: {
          name: `${TEST_PREFIX}-resume-paused`,
          jobType: "http",
          url: "https://example.com",
          method: "GET",
          headers: [],
          assertions: [],
          active: false,
        },
      });

      const result = await resumeMonitor({ ctx, input: { id: row.id } });
      expect(result.monitorId).toBe(row.id);
      expect(result.active).toBe(true);
      expect(result.changed).toBe(true);

      await expectAuditRow({
        workspaceId: teamCtx.workspace.id,
        action: "monitor.update",
        entityType: "monitor",
        entityId: row.id,
        db: tx,
      });
    });
  });

  test("resuming an already-active monitor — changed: false, no audit row", async () => {
    await withTestTransaction(async (tx) => {
      const ctx = { ...teamCtx, db: tx };
      const row = await createMonitor({
        ctx,
        input: {
          name: `${TEST_PREFIX}-resume-idempotent`,
          jobType: "http",
          url: "https://example.com",
          method: "GET",
          headers: [],
          assertions: [],
          active: true,
        },
      });

      const result = await resumeMonitor({ ctx, input: { id: row.id } });
      expect(result.active).toBe(true);
      expect(result.changed).toBe(false);

      const rows = await readAuditLog({
        workspaceId: teamCtx.workspace.id,
        entityType: "monitor",
        entityId: row.id,
        db: tx,
      });
      const updates = rows.filter((r) => r.action === "monitor.update");
      expect(updates).toHaveLength(0);
    });
  });

  test("rejects read-only actor", async () => {
    await withTestTransaction(async (tx) => {
      const ctx = {
        ...makeApiKeyCtx(teamCtx.workspace, {
          keyId: "k-resume-read",
          userId: 1,
          scopes: ["read"],
        }),
        db: tx,
      };
      await expect(
        resumeMonitor({ ctx, input: { id: 99999 } }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });
  });
});

describe("pause-resume roundtrip", () => {
  test("pause → resume → pause produces correct changed flags", async () => {
    await withTestTransaction(async (tx) => {
      const ctx = { ...teamCtx, db: tx };
      const row = await createMonitor({
        ctx,
        input: {
          name: `${TEST_PREFIX}-roundtrip`,
          jobType: "http",
          url: "https://example.com",
          method: "GET",
          headers: [],
          assertions: [],
          active: true,
        },
      });

      // Pause (active was true → changed)
      const r1 = await pauseMonitor({ ctx, input: { id: row.id } });
      expect(r1.changed).toBe(true);
      expect(r1.active).toBe(false);

      // Resume (active was false → changed)
      const r2 = await resumeMonitor({ ctx, input: { id: row.id } });
      expect(r2.changed).toBe(true);
      expect(r2.active).toBe(true);

      // Pause again (active was true → changed)
      const r3 = await pauseMonitor({ ctx, input: { id: row.id } });
      expect(r3.changed).toBe(true);
      expect(r3.active).toBe(false);
    });
  });
});
