import { afterEach, expect, it, vi } from "vitest";
import type { ToolCall, ToolResult } from "./events";
import { openPlanReviewDraft, planReviewDraftPath } from "./planReviewDrafts";
import { onUiOpenFile } from "./uiFileRequests";

const PLAN = "/home/user/.claude/plans/0f1e2d3c-drafts/plan-for-review.md";

function toolCall(callId: string, name: string, filePath: string): ToolCall {
  return {
    type: "tool_call",
    name,
    arguments: { file_path: filePath, content: "# Plan" },
    callId,
    status: "completed",
    agentName: "claude",
    itemId: "",
    responseId: "",
  };
}

function toolResult(callId: string, output: string): ToolResult {
  return { type: "tool_result", callId, output, itemId: "", responseId: "" };
}

let stopListening: (() => void) | null = null;

function listen() {
  const opened = vi.fn();
  stopListening = onUiOpenFile(opened);
  return opened;
}

afterEach(() => {
  stopListening?.();
  stopListening = null;
});

it("recognizes Claude's file tools writing a plan for review", () => {
  expect(planReviewDraftPath("Write", { file_path: PLAN })).toBe(PLAN);
  expect(planReviewDraftPath("Edit", { file_path: PLAN })).toBe(PLAN);
  expect(planReviewDraftPath("MultiEdit", { file_path: PLAN })).toBe(PLAN);
  expect(planReviewDraftPath("Read", { file_path: PLAN })).toBeNull();
  expect(planReviewDraftPath("Write", { file_path: "/repo/plan-for-review.md" })).toBeNull();
  expect(planReviewDraftPath("Write", { file_path: "/x/plans/notes/plan-for-review.md" })).toBeNull();
});

it("opens the plan in the writing session once the write succeeds", () => {
  const opened = listen();
  openPlanReviewDraft(toolCall("call-write", "Write", PLAN), "session-a");
  expect(opened).not.toHaveBeenCalled();
  openPlanReviewDraft(toolResult("call-write", `File created successfully at: ${PLAN}`), "session-a");
  expect(opened).toHaveBeenCalledTimes(1);
  expect(opened).toHaveBeenCalledWith({ type: "ui_open_file", path: PLAN }, "session-a");
});

it("leaves the sidebar alone for a failed write or another file", () => {
  const opened = listen();
  openPlanReviewDraft(toolCall("call-failed", "Edit", PLAN), "session-a");
  openPlanReviewDraft(
    toolResult("call-failed", "<tool_use_error>File has not been read yet.</tool_use_error>"),
    "session-a",
  );
  openPlanReviewDraft(toolCall("call-other", "Write", "/repo/src/main.rs"), "session-a");
  openPlanReviewDraft(toolResult("call-other", "File created successfully"), "session-a");
  expect(opened).not.toHaveBeenCalled();
});

it("opens a redelivered write only once", () => {
  const opened = listen();
  for (let delivery = 0; delivery < 2; delivery++) {
    openPlanReviewDraft(toolCall("call-again", "Edit", PLAN), "session-a");
    openPlanReviewDraft(toolResult("call-again", "The file has been updated."), "session-a");
  }
  expect(opened).toHaveBeenCalledTimes(1);
});
