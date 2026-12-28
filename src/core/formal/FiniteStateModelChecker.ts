/**
 * @module FiniteStateModelChecker
 * @description
 * Exhaustive BFS state-space model checker (TLA+-style) verifying safety invariants,
 * deadlock freedom, and minimal counterexample traces across finite state machines.
 */

export interface FsmTransition<TState, TAction extends string> {
  readonly action: TAction;
  readonly guard: (state: TState) => boolean;
  readonly apply: (state: TState) => TState;
}

export interface StateInvariant<TState> {
  readonly code: string;
  readonly description: string;
  readonly predicate: (state: TState) => boolean;
}

export interface FormalVerificationReport<TState, TAction extends string> {
  readonly verified: boolean;
  readonly exploredStatesCount: number;
  readonly exploredEdgesCount: number;
  readonly deadlockedStates: readonly TState[];
  readonly violatedInvariantCode: string | null;
  readonly counterexampleTrace: readonly TAction[] | null;
  readonly failingState: TState | null;
}

export interface FiniteStateModelConfig<TState, TAction extends string> {
  readonly initialStates: readonly TState[];
  readonly serializeState: (state: TState) => string;
  readonly isTerminalState: (state: TState) => boolean;
  readonly transitions: readonly FsmTransition<TState, TAction>[];
  readonly invariants: readonly StateInvariant<TState>[];
  readonly maxStateSpaceLimit?: number;
}

export class FiniteStateModelChecker {
  public static verify<TState, TAction extends string>(
    config: FiniteStateModelConfig<TState, TAction>
  ): FormalVerificationReport<TState, TAction> {
    const maxLimit = config.maxStateSpaceLimit ?? 50_000;
    const visitedKeys = new Set<string>();
    const queue: Array<{ readonly state: TState; readonly trace: readonly TAction[] }> = [];

    for (const init of config.initialStates) {
      const key = config.serializeState(init);
      if (!visitedKeys.has(key)) {
        visitedKeys.add(key);
        queue.push({ state: init, trace: [] });
      }
    }

    const deadlockedStates: TState[] = [];
    let exploredEdgesCount = 0;
    let head = 0;

    while (head < queue.length) {
      if (visitedKeys.size > maxLimit) {
        throw new Error(`STATE_SPACE_EXPLOSION_GUARD: exceeded ${maxLimit} distinct states`);
      }

      const current = queue[head++];
      if (!current) continue;

      // 1. Check all safety invariants on the current reachable state
      for (const inv of config.invariants) {
        if (!inv.predicate(current.state)) {
          return {
            verified: false,
            exploredStatesCount: visitedKeys.size,
            exploredEdgesCount,
            deadlockedStates,
            violatedInvariantCode: inv.code,
            counterexampleTrace: current.trace,
            failingState: current.state,
          };
        }
      }

      // 2. Enumerate all enabled outgoing transitions
      let enabledTransitionsCount = 0;
      for (const tr of config.transitions) {
        if (!tr.guard(current.state)) continue;
        enabledTransitionsCount++;
        exploredEdgesCount++;

        const nextState = tr.apply(current.state);
        const nextKey = config.serializeState(nextState);

        if (!visitedKeys.has(nextKey)) {
          visitedKeys.add(nextKey);
          queue.push({
            state: nextState,
            trace: [...current.trace, tr.action],
          });
        }
      }

      // 3. Detect non-terminal deadlock states
      if (enabledTransitionsCount === 0 && !config.isTerminalState(current.state)) {
        deadlockedStates.push(current.state);
      }
    }

    return {
      verified: deadlockedStates.length === 0,
      exploredStatesCount: visitedKeys.size,
      exploredEdgesCount,
      deadlockedStates,
      violatedInvariantCode: deadlockedStates.length > 0 ? 'DEADLOCK_DETECTED' : null,
      counterexampleTrace: null,
      failingState: deadlockedStates[0] ?? null,
    };
  }
}
