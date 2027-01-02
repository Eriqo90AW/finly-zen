import { supabase } from "../../../lib/supabase";
import type { ScenarioEdits } from "../../../utils/planner";
import { parseScenarioEdits } from "../model/plannerStorage";

export interface PlannerScenarioSync {
  load(userId: string, localSeed: ScenarioEdits): Promise<ScenarioEdits>;
  save(userId: string, edits: ScenarioEdits): Promise<void>;
}

export async function readSyncedPlannerEdits(userId: string): Promise<ScenarioEdits | undefined> {
  const { data, error } = await supabase
    .from("planner_scenarios")
    .select("edits")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return parseScenarioEdits(data?.edits) ?? undefined;
}

export const defaultPlannerScenarioSync: PlannerScenarioSync = {
  async load(userId: string, localSeed: ScenarioEdits): Promise<ScenarioEdits> {
    const { error: initError } = await supabase.rpc("initialize_planner_scenario", {
      p_edits: localSeed,
    });
    if (initError) throw initError;

    const { data, error } = await supabase
      .from("planner_scenarios")
      .select("edits")
      .eq("user_id", userId)
      .single();
    if (error) throw error;

    const edits = parseScenarioEdits(data?.edits);
    if (!edits) throw new Error("Invalid synced Planner scenario.");
    return edits;
  },

  async save(userId: string, edits: ScenarioEdits): Promise<void> {
    const { error } = await supabase.from("planner_scenarios").upsert(
      {
        user_id: userId,
        schema_version: 1,
        edits,
      },
      { onConflict: "user_id" },
    );
    if (error) throw error;
  },
};
