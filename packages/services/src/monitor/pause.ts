import { eq } from "@openstatus/db";
import { monitor } from "@openstatus/db/src/schema";

import { emitAudit } from "../audit";
import { requireScope } from "../auth";
import { type ServiceContext, withTransaction } from "../context";
import { getMonitorInWorkspace } from "./internal";
import { PauseMonitorInput, ResumeMonitorInput } from "./schemas";

export type PauseResumeResult = {
  monitorId: number;
  active: boolean;
  changed: boolean;
};

export async function pauseMonitor(args: {
  ctx: ServiceContext;
  input: PauseMonitorInput;
}): Promise<PauseResumeResult> {
  const { ctx } = args;
  requireScope(ctx, "write");
  const input = PauseMonitorInput.parse(args.input);

  return withTransaction(ctx, async (tx) => {
    const existing = await getMonitorInWorkspace({
      tx,
      id: input.id,
      workspaceId: ctx.workspace.id,
    });

    const changed = (existing.active ?? false) !== false;

    const updated = await tx
      .update(monitor)
      .set({ active: false, updatedAt: new Date() })
      .where(eq(monitor.id, existing.id))
      .returning()
      .get();

    await emitAudit(tx, ctx, {
      action: "monitor.update",
      entityType: "monitor",
      entityId: existing.id,
      before: existing,
      after: updated,
    });

    return { monitorId: existing.id, active: false, changed };
  });
}

export async function resumeMonitor(args: {
  ctx: ServiceContext;
  input: ResumeMonitorInput;
}): Promise<PauseResumeResult> {
  const { ctx } = args;
  requireScope(ctx, "write");
  const input = ResumeMonitorInput.parse(args.input);

  return withTransaction(ctx, async (tx) => {
    const existing = await getMonitorInWorkspace({
      tx,
      id: input.id,
      workspaceId: ctx.workspace.id,
    });

    const changed = (existing.active ?? false) !== true;

    const updated = await tx
      .update(monitor)
      .set({ active: true, updatedAt: new Date() })
      .where(eq(monitor.id, existing.id))
      .returning()
      .get();

    await emitAudit(tx, ctx, {
      action: "monitor.update",
      entityType: "monitor",
      entityId: existing.id,
      before: existing,
      after: updated,
    });

    return { monitorId: existing.id, active: true, changed };
  });
}
