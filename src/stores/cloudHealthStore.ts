import { create } from 'zustand';

/**
 * Why this till cannot sync although the cloud answers. Unlike a lost connection, neither goes away by waiting:
 *
 *   * `signin`: it is not signed in, or its login was refused.
 *   * `access`: it is signed in, but the cloud no longer lets it into its store.
 */
export type CloudProblem = 'signin' | 'access';

interface CloudHealthState {
  problem: CloudProblem | null;
  setProblem: (problem: CloudProblem | null) => void;
}

/** Not persisted: after a restart the till finds out again. */
export const useCloudHealthStore = create<CloudHealthState>()((set) => ({
  problem: null,
  setProblem: (problem) => set({ problem }),
}));
