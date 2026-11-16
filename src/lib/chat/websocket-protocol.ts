/**
 * WebSocket frame types for the chat generation protocol.
 *
 * The DO and the client communicate via JSON frames sent as WebSocket text
 * messages. Each frame is a single object with a `type` discriminator.
 *
 * Generation is started exclusively via POST /api/chat (which awaits the DO's
 * /start), so the client WebSocket is listen-only plus `chat:stop` and MCP
 * elicitation answers.
 */
import type { ElicitationRequest, ElicitResult } from "@ai-sdk/mcp";

export type ClientToServerPayload =
	| { type: "chat:stop" }
	| {
			type: "chat:elicitation-response";
			data: {
				id: string;
				action: ElicitResult["action"];
				content?: ElicitResult["content"];
			};
	  };

export type ServerToClientPayload =
	| { type: "chat:chunk"; chunk: unknown }
	| { type: "chat:done" }
	| { type: "chat:ready" }
	| { type: "chat:title"; title: string }
	| { type: "chat:error"; error: string }
	| {
			/**
			 * A background task changed state. Pushed the moment the Sandbox DO
			 * reports it, so the task card updates without waiting for the model
			 * to poll or for the result to be injected into the turn.
			 */
			type: "chat:task";
			data: {
				taskId: string;
				status:
					| "running"
					| "succeeded"
					| "failed"
					| "cancelled"
					| "timed_out"
					| "lost";
				label?: string;
				exitCode?: number | null;
				elapsedSec?: number;
				tail?: string;
			};
	  }
	| {
			type: "chat:elicitation";
			data: { id: string; request: ElicitationRequest };
	  }
	| { type: "chat:elicitation-close"; data: { id: string } }
	/**
	 * A council turn finished its member round. Broadcast before the synthesis
	 * streams so the thread can show which models answered while the synthesizer
	 * is still writing.
	 */
	| {
			type: "chat:council";
			data: { members: { modelId: string; label: string }[]; dropped: string[] };
	  }
	/**
	 * Per-agent sandbox provisioning progress.
	 *
	 * Setup runs before the model's first tool call, so there is no tool part to
	 * attach it to — the model has not called anything yet. The AI SDK's
	 * preliminary generator yields do not reliably reach the UI on this path, so
	 * progress is pushed over the socket instead: the client renders a setup row
	 * at the head of the turn and clears it when the run starts.
	 *
	 * `done` frames are sent for the terminal state (ready or failed); the client
	 * keeps the row briefly, then drops it.
	 */
	| {
			type: "chat:setup";
			data: {
				phase: "warming" | "checking" | "installing" | "ready" | "failed";
				message: string;
				agentId?: string;
				cached?: boolean;
				installed?: string[];
			};
	  };

export type ChatSocketPayload = ClientToServerPayload | ServerToClientPayload;
