/**
 * @file AssetDependencyGraphEngine.ts
 * @module domain/graph/AssetDependencyGraphEngine
 * @description
 * IEC 81346 Causal Dependency DAG Engine (TypeScript Strict Tier-3).
 * Enforces acyclic plant utility topology via Kahn's O(V + E) topological sort,
 * computes pre-isolation LOTO Blast Radius (diamond-safe BFS), and infers the
 * nearest common root feeder for simultaneous multi-asset failures.
 */

export type UtilityMedium = 'ELECTRICAL' | 'PNEUMATIC' | 'HYDRAULIC' | 'COOLING' | 'MECHANICAL_DRIVE';

export interface DependencyEdge {
  readonly providerTag: string; // e.g., COMP-AIR-MAIN-01
  readonly consumerTag: string; // e.g., MAC01-PNEU-V02
  readonly medium: UtilityMedium;
}

export interface BlastRadiusReport {
  readonly isolatedTag: string;
  readonly directlyImpacted: readonly string[];
  readonly transitivelyImpacted: readonly string[];
  readonly totalImpactedCount: number;
}

export class AssetDependencyGraphEngine {
  private readonly forwardAdj = new Map<string, Map<string, UtilityMedium>>();
  private readonly reverseAdj = new Map<string, Set<string>>();
  private readonly allNodes = new Set<string>();

  public constructor(edges: readonly DependencyEdge[]) {
    for (const e of edges) {
      this.addEdge(e);
    }
  }

  private addEdge(edge: DependencyEdge): void {
    if (edge.providerTag === edge.consumerTag) {
      throw new Error(`DAG_SELF_LOOP_FORBIDDEN: ${edge.providerTag}`);
    }
    this.allNodes.add(edge.providerTag);
    this.allNodes.add(edge.consumerTag);

    let targets = this.forwardAdj.get(edge.providerTag);
    if (!targets) {
      targets = new Map();
      this.forwardAdj.set(edge.providerTag, targets);
    }
    const hadEdge = targets.has(edge.consumerTag);
    const previousMedium = targets.get(edge.consumerTag);
    targets.set(edge.consumerTag, edge.medium);

    let parents = this.reverseAdj.get(edge.consumerTag);
    if (!parents) {
      parents = new Set();
      this.reverseAdj.set(edge.consumerTag, parents);
    }
    const hadParent = parents.has(edge.providerTag);
    parents.add(edge.providerTag);

    if (this.hasCycle()) {
      if (hadEdge && previousMedium !== undefined) {
        targets.set(edge.consumerTag, previousMedium);
      } else {
        targets.delete(edge.consumerTag);
      }
      if (!hadParent) {
        parents.delete(edge.providerTag);
      }
      throw new Error(`DAG_CYCLE_DETECTED: ${edge.providerTag} -> ${edge.consumerTag}`);
    }
  }

  /** Cycle detection via Kahn's algorithm in O(V + E) */
  private hasCycle(): boolean {
    const inDegree = new Map<string, number>();
    for (const node of this.allNodes) inDegree.set(node, 0);

    for (const targets of this.forwardAdj.values()) {
      for (const consumer of targets.keys()) {
        inDegree.set(consumer, (inDegree.get(consumer) ?? 0) + 1);
      }
    }

    const queue: string[] = [];
    for (const [node, deg] of inDegree.entries()) {
      if (deg === 0) queue.push(node);
    }

    let visitedCount = 0;
    let head = 0;
    while (head < queue.length) {
      const curr = queue[head++];
      if (curr === undefined) continue;
      visitedCount++;
      const neighbors = this.forwardAdj.get(curr);
      if (!neighbors) continue;
      for (const next of neighbors.keys()) {
        const nextDeg = (inDegree.get(next) ?? 0) - 1;
        inDegree.set(next, nextDeg);
        if (nextDeg === 0) queue.push(next);
      }
    }

    return visitedCount !== this.allNodes.size;
  }

  /** Returns all registered provider nodes that feed at least one downstream asset */
  public getProviderTags(): readonly string[] {
    return [...this.forwardAdj.keys()];
  }

  /** Returns all nodes registered in the dependency graph */
  public getAllNodes(): readonly string[] {
    return [...this.allNodes];
  }

  /** Returns all direct edges in the graph */
  public getEdges(): readonly DependencyEdge[] {
    const edges: DependencyEdge[] = [];
    for (const [providerTag, targets] of this.forwardAdj.entries()) {
      for (const [consumerTag, medium] of targets.entries()) {
        edges.push({ providerTag, consumerTag, medium });
      }
    }
    return edges;
  }

  /** Computes downstream LOTO Blast Radius before energy isolation (CONSIGNE) */
  public computeLotoBlastRadius(isolatedTag: string): BlastRadiusReport {
    const directMap = this.forwardAdj.get(isolatedTag);
    const directlyImpacted = directMap ? [...directMap.keys()] : [];

    const visited = new Set<string>([isolatedTag]);
    const queue: string[] = [...directlyImpacted];
    for (const d of directlyImpacted) visited.add(d);

    const transitivelyImpacted: string[] = [];
    let head = 0;

    while (head < queue.length) {
      const current = queue[head++];
      if (current === undefined) continue;
      transitivelyImpacted.push(current);

      const children = this.forwardAdj.get(current);
      if (!children) continue;
      for (const child of children.keys()) {
        if (!visited.has(child)) {
          visited.add(child);
          queue.push(child);
        }
      }
    }

    return {
      isolatedTag,
      directlyImpacted,
      transitivelyImpacted,
      totalImpactedCount: transitivelyImpacted.length,
    };
  }

  /**
   * Infers the nearest common upstream root feeder explaining multiple simultaneous failures.
   */
  public inferCommonRootCause(failingAssetTags: readonly string[]): string | null {
    if (failingAssetTags.length < 2) return null;

    const ancestorDistanceMaps: Map<string, number>[] = [];

    for (const tag of failingAssetTags) {
      const distMap = new Map<string, number>([[tag, 0]]);
      const queue: string[] = [tag];
      let head = 0;

      while (head < queue.length) {
        const curr = queue[head++];
        if (curr === undefined) continue;
        const currDist = distMap.get(curr) ?? 0;
        const parents = this.reverseAdj.get(curr);
        if (!parents) continue;

        for (const p of parents) {
          if (!distMap.has(p)) {
            distMap.set(p, currDist + 1);
            queue.push(p);
          }
        }
      }
      ancestorDistanceMaps.push(distMap);
    }

    const firstMap = ancestorDistanceMaps[0];
    if (!firstMap) return null;

    let bestCandidate: string | null = null;
    let minTotalDistance = Number.POSITIVE_INFINITY;

    for (const candidate of firstMap.keys()) {
      let totalDist = 0;
      let commonToAll = true;

      for (const map of ancestorDistanceMaps) {
        const d = map.get(candidate);
        if (d === undefined) {
          commonToAll = false;
          break;
        }
        totalDist += d;
      }

      if (commonToAll && totalDist > 0 && totalDist < minTotalDistance) {
        minTotalDistance = totalDist;
        bestCandidate = candidate;
      }
    }

    return bestCandidate;
  }
}
