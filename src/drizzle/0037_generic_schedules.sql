-- Generic (agent-less) schedules.
--
-- A schedule may now be a plain prompt with no agent behind it. Those run in
-- the default mode (`siora`) and are marked `action.generic = true`, so several
-- of them can share the same agent_id — which the old blanket
-- unique(user_id, agent_id) forbade.
--
-- The constraint becomes partial: it applies only to agent-bound schedules.
DROP INDEX IF EXISTS "agent_schedules_user_agent_uidx";--> statement-breakpoint
CREATE UNIQUE INDEX "agent_schedules_user_agent_uidx"
  ON "agent_schedules" USING btree ("user_id", "agent_id")
  WHERE ("action"->>'generic')::boolean IS NOT TRUE;
