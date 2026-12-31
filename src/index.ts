/**
 * The "label" actor: a pure classifier mapping a work unit's surface state to
 * a disposition (`ok | prune | repair | review`). A decision table, not XState.
 *
 * Side-effect-free and **self-contained** — it owns its input contract
 * (`ClassifyInput`) rather than importing github.ts's `BoardUnit`, so it stands
 * on its own as the labeling stage between extract (scout) and act
 * (surface-sync). See docs/architecture/standalone-modules.md.
 */
import { z } from "zod";

/** The label actor's verdict for a work unit. */
export type Disposition = "ok" | "prune" | "repair" | "review";

// Internal validator. Kept private so no zod type reaches the public API —
// zod's types are transitively "slow" for JSR's fast-check, so exposing any of
// them would forfeit fast-types. The explicit `Disposition` union + the
// `parseDisposition` boundary give callers full type safety AND fast-types.
const dispositionSchema = z.enum(["ok", "prune", "repair", "review"]);

/** Validate an unknown value as a {@link Disposition}; throws if it isn't one. */
export function parseDisposition(value: unknown): Disposition {
  return dispositionSchema.parse(value);
}

/**
 * Input contract for the classifier — the minimal surface state it labels.
 * Any richer board-unit shape (github's `BoardUnit`, a scout snapshot unit)
 * structurally satisfies it.
 */
export type ClassifyInput = {
  status: {
    remote: { problem: string; pr: string; branch: string };
    local: { problem: string; branch: string; dir: string };
  };
  local: {
    staged: number | null;
    unstaged: number | null;
    untracked: number | null;
    conflicts: number | null;
  };
  artifacts: { worktree: boolean; branch: boolean; pr: boolean };
  issueFeatureEnabled: boolean;
  /**
   * `clean` / `dirty` / `completed` from `status.remote.gh_issue` (or
   * `beads_issue` for routed prefixes); `disabled` when the feature is
   * off and we have no authority to consult.
   */
  issueStatus: "clean" | "dirty" | "completed" | "disabled";
};

// A null count is "nothing to count" only when there is no worktree. With a
// worktree it means the count was not taken, so the state is not known clean.
function localOperatorStateClean(local: ClassifyInput["local"], worktree: boolean): boolean {
  const counts = [local.staged, local.unstaged, local.untracked, local.conflicts];
  return counts.every((n) => n === 0 || (n == null && !worktree));
}

/** Classify a work unit's surface state into a {@link Disposition} — a pure decision table (ok/prune/repair/review). */
export function classify(input: ClassifyInput): Disposition {
  const { status, issueFeatureEnabled, issueStatus, artifacts, local } = input;

  // Structural/authority ambiguity → review. Operator must adjudicate.
  if (status.remote.problem === "yes" || status.local.problem === "yes") {
    return "review";
  }

  const issueCompleted = issueFeatureEnabled && issueStatus === "completed";
  const prCompleted = status.remote.pr === "completed";
  const localClean = localOperatorStateClean(local, artifacts.worktree);

  // Prune: terminal lifecycle on every authority + no operator state to lose.
  if (issueCompleted && prCompleted && localClean) {
    return "prune";
  }

  // Closed authority but not fully wound down → review (operator state at risk).
  if (issueCompleted || prCompleted) {
    return "review";
  }

  const issueActive = issueFeatureEnabled && issueStatus === "dirty";
  const prActive = status.remote.pr === "dirty";
  const authorityActive = issueActive || prActive;

  if (!authorityActive) {
    // No authority asserts this row exists. Ambiguous unless everything is
    // already cleared up.
    if (
      !artifacts.worktree &&
      status.local.branch !== "dirty" &&
      status.remote.branch !== "dirty"
    ) {
      return "ok";
    }
    return "review";
  }

  // Authority active. Compute parity per surface against the "all four
  // present" expectation: worktree + local branch + remote branch + PR.
  //
  // Presence semantics:
  //   local.branch: "missing" = no branch; "clean"/"dirty" = branch exists
  //     (note: "clean" is also returned when !branchExists, so use artifacts.branch)
  //   remote.branch: "missing" = ref not on remote; "clean"/"dirty" = ref exists
  //   remote.pr: "clean" = NO PR; "dirty" = open PR; "completed" = merged/closed
  const worktreePresent = artifacts.worktree && status.local.dir === "present";
  const localBranchPresent = artifacts.branch;
  const remoteBranchPresent = status.remote.branch !== "missing";
  const prPresent = status.remote.pr === "dirty" && artifacts.pr;

  if (worktreePresent && localBranchPresent && remoteBranchPresent && prPresent) {
    return "ok";
  }

  // Repair only when there's no operator state at risk (clean local).
  // Otherwise the operator should look at it.
  if (localClean) {
    return "repair";
  }

  return "review";
}
