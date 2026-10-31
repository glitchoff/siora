/**
 * Live background-task state, pushed over the chat WebSocket (`chat:task`).
 *
 * The task card's authoritative state is the tool part in the thread, which
 * only changes when the model's turn advances. This store is the faster path:
 * the Sandbox DO reports a transition, the ChatGeneration DO broadcasts a
 * frame, and the card re-renders immediately — so a task flips to Done the
 * moment it ends rather than at the next step boundary.
 *
 * Keyed by taskId. Cleared per thread when it goes away.
 */
import { create } from "zustand";

export type LiveTaskStatus =
	| "running"
	| "succeeded"
	| "failed"
	| "cancelled"
	| "timed_out"
	| "lost";

export interface LiveTask {
	taskId: string;
	status: LiveTaskStatus;
	label?: string;
	exitCode?: number | null;
	elapsedSec?: number;
	tail?: string;
}

interface TaskState {
	tasks: Record<string, LiveTask>;
	apply: (task: LiveTask) => void;
	clear: () => void;
}

export const useTaskStore = create<TaskState>((set) => ({
	tasks: {},
	apply: (task) =>
		set((s) => ({
			tasks: {
				...s.tasks,
				[task.taskId]: { ...s.tasks[task.taskId], ...task },
			},
		})),
	clear: () => set({ tasks: {} }),
}));
