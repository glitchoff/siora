/**
 * Live sandbox-provisioning state, pushed over the chat WebSocket (`chat:setup`).
 *
 * Setup runs before the model's first tool call, so there is no tool part in the
 * thread to attach it to — the model has not called anything yet. This store is
 * the only place the UI can read provisioning progress from: the setup row reads
 * it directly. It is cleared as soon as the generation starts streaming real
 * output (first text delta or tool call), and on failure, so a completed or
 * aborted setup never lingers over the answer.
 */
import { create } from "zustand";

export type SetupPhaseName = "warming" | "checking" | "installing" | "ready" | "failed";

export interface SetupState {
	phase: SetupPhaseName;
	message: string;
	agentId?: string;
	cached?: boolean;
	installed?: string[];
}

interface SetupStoreState {
	/** Null when nothing is setting up. */
	setup: SetupState | null;
	apply: (state: SetupState) => void;
	clear: () => void;
}

export const useSetupStore = create<SetupStoreState>((set) => ({
	setup: null,
	apply: (setup) => set({ setup }),
	clear: () => set({ setup: null }),
}));
