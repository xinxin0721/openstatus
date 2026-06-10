import type {
  AgentToolInput,
  AgentToolOutput,
} from "@openstatus/services/agent-tools";

import type { Presenter } from "./types";

export const pauseMonitorPresenter: Presenter = ({ input, output }) => {
  const i = input as AgentToolInput<"pause_monitor">;
  const o = output as AgentToolOutput<"pause_monitor">;
  if (o.changed) return `:white_check_mark: Monitor #${i.monitorId} paused.`;
  return `:information_source: Monitor #${i.monitorId} is already paused.`;
};

export const resumeMonitorPresenter: Presenter = ({ input, output }) => {
  const i = input as AgentToolInput<"resume_monitor">;
  const o = output as AgentToolOutput<"resume_monitor">;
  if (o.changed) return `:white_check_mark: Monitor #${i.monitorId} resumed.`;
  return `:information_source: Monitor #${i.monitorId} is already active.`;
};
