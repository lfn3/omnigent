// Claude Code writes a plan for review to `<config>/plans/<session>-drafts/plan-for-review.md`
// and tells the user it opens in a sidebar. Open it in the Files sidebar once the write lands.

import type { StreamEvent } from "./events";
import { editErrorMessage } from "./toolValue";
import { emitUiOpenFile } from "./uiFileRequests";

const PLAN_REVIEW_DRAFT_RE = /\/plans\/[^/]+-drafts\/plan-for-review\.md$/;
const PLAN_WRITE_TOOLS = new Set(["Write", "Edit", "MultiEdit"]);
const MAX_REMEMBERED_CALLS = 256;

/** The absolute plan path a Claude file tool call writes, or `null` for any other call. */
export function planReviewDraftPath(name: string, args: Record<string, unknown>): string | null {
  if (!PLAN_WRITE_TOOLS.has(name)) return null;
  const path = args.file_path;
  return typeof path === "string" && PLAN_REVIEW_DRAFT_RE.test(path) ? path : null;
}

const pendingWrites = new Map<string, string>();
// A reconnecting stream can deliver a call again; open each plan write once.
const openedCalls = new Set<string>();

/** Keep a bounded memory: drop the oldest call before adding one past the limit. */
function makeRoom(calls: Set<string> | Map<string, string>): void {
  if (calls.size < MAX_REMEMBERED_CALLS) return;
  const oldest = calls.keys().next();
  if (!oldest.done) calls.delete(oldest.value);
}

/** Ask the session's sidebar to open the plan once a plan write's result arrives without an error. */
export function openPlanReviewDraft(event: StreamEvent, conversationId: string | null): void {
  if (event.type === "tool_call") {
    const path = planReviewDraftPath(event.name, event.arguments);
    if (path === null || openedCalls.has(event.callId)) return;
    makeRoom(pendingWrites);
    pendingWrites.set(event.callId, path);
    return;
  }
  if (event.type !== "tool_result") return;
  const path = pendingWrites.get(event.callId);
  if (path === undefined) return;
  pendingWrites.delete(event.callId);
  if (editErrorMessage(event.output) !== null) return;
  makeRoom(openedCalls);
  openedCalls.add(event.callId);
  emitUiOpenFile({ type: "ui_open_file", path }, conversationId);
}
