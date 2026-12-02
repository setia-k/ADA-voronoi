import { type Edge, type Point, geo } from "./geometry.ts";
import { type Cut, type Line, type Step, picture } from "./renderer.ts";

type Result = { edges: Edge[]; log: Step[] };
type Group = { sites: Point[], hull: Point[] }

// smoll helpers
const wrap = (i: number, length: number) => (i + length) % length;
// 

function findBisector(p: Point, q: Point): Edge {
  const INFINITE = 1e9; // magic number far from canvas
  const mid = geo.midpoint(p, q);
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const len = Math.hypot(dx, dy);
  const dir = { x: -dy / len, y: dx / len };
  return {
    a: { x: mid.x - INFINITE * dir.x, y: mid.y - INFINITE * dir.y },
    b: { x: mid.x + INFINITE * dir.x, y: mid.y + INFINITE * dir.y },
    pair: { p, q },
  };
}

// old v1
function findBridge(left: Point[], right: Point[], upper: boolean): [Point, Point] {
  const all = [...left, ...right];
  let best: [Point, Point] | null = null;

  for (const l of left) {
    for (const r of right) {
      // nothing above the upper bridge, nothing below the lower one
      const ok = all.every((p) => (upper ? geo.cross(l, r, p) >= 0 : geo.cross(l, r, p) <= 0));
      if (ok && (best === null || geo.toDistance(l, r) < geo.toDistance(best[0], best[1]))) best = [l, r];
    }
  }
  if (best) return best;
  throw new Error("no bridge found");
}

// v2, left and right now from hulls
function findBetterBridge(left: Point[], right: Point[], upper: boolean): [Point, Point] {

  // rightmost left and leftmost right
  let l = left.reduce((best, p, i) => (geo.byXThenY(p, left[best]) > 0 ? i : best), 0)
  let r = right.reduce((best, p, i) => (geo.byXThenY(p, right[best]) < 0 ? i : best), 0)

  const lstep = upper ? -1 : 1;
  const rstep = -lstep
  const nextL = (): number => wrap(l + lstep, left.length);
  const nextR = (): number => wrap(r + rstep, right.length);

  const sign = upper ? 1 : -1;
  const stickoutPoint = (p: Point): boolean => sign * geo.cross(left[l], right[r], p) < 0;

  let moved = true;
  while (moved) {
    moved = false;
    while (stickoutPoint(left[nextL()])) { l = nextL(); moved = true; }
    while (stickoutPoint(right[nextR()])) { r = nextR(); moved = true; }
  }

  return [left[l], right[r]]
}

// clockwise scan
function mergeHull(left: Point[], right: Point[], upper: [Point, Point], lower: [Point, Point]): Point[] {
  const hull: Point[] = [];
  for (let i = right.indexOf(upper[1]); ; i = wrap(i + 1, right.length)) {
    hull.push(right[i]);
    if (right[i] === lower[1]) break;
  }
  for (let i = left.indexOf(lower[0]); ; i = wrap(i + 1, left.length)) {
    hull.push(left[i]);
    if (left[i] === upper[0]) break;
  }
  return hull;
}

const walk = {
  // point where segment p1 p2 crosses p3 p4, t = how far along p1 p2
  crossing(p1: Point, p2: Point, p3: Point, p4: Point): { point: Point; t: number } | null {
    const d1 = { x: p2.x - p1.x, y: p2.y - p1.y };
    const d2 = { x: p4.x - p3.x, y: p4.y - p3.y };
    const denom = d1.x * d2.y - d1.y * d2.x;
    if (denom === 0) return null;
    const w = { x: p3.x - p1.x, y: p3.y - p1.y };
    const t = (w.x * d2.y - w.y * d2.x) / denom;
    const u = (w.x * d1.y - w.y * d1.x) / denom;
    
    const tolerance = 1e-6 / Math.hypot(d2.x, d2.y);
    if (t < 0 || t > 1 || u < -tolerance || u > 1 + tolerance) return null;
    return { point: { x: p1.x + t * d1.x, y: p1.y + t * d1.y }, t };
  },

  // does edge e separate site s from something?
  touches(e: Edge, s: Point): boolean {
    return e.pair.p === s || e.pair.q === s;
  },

  // the site on the other side of e from s
  other(e: Edge, s: Point): Point {
    return e.pair.p === s ? e.pair.q : e.pair.p;
  },
};

function solveVoronoi(points: readonly Point[]): Result {
  const edges: Edge[] = [];
  const edgesOf = new Map<Point, Edge[]>();
  const log: Step[] = [];

  const addEdge = (e: Edge): void => {
    edges.push(e);
    for (const s of [e.pair.p, e.pair.q]) {
      const list = edgesOf.get(s);
      if (list) list.push(e);
      else edgesOf.set(s, [e]);
    }
  };

  // divide lines waiting for their merge (only drawn, the split itself is by index)
  const cuts: Cut[] = [];

  // divide, solve, merge
  function solve(sites: Point[], depth: number): Group {
    if (sites.length === 1) return { sites, hull: [sites[0]] };

    const mid = Math.ceil(sites.length / 2);
    const left = sites.slice(0, mid);
    const right = sites.slice(mid);
    cuts.push({ x: (left[mid - 1].x + right[0].x) / 2, depth });
    log.push(picture.divide(edges, cuts, left, right));

    return mergeVoronoi(solve(left, depth + 1), solve(right, depth + 1));
  }

  if (points.length > 0) solve([...points].sort(geo.byXThenY), 0);

  if (log.length > 0) log.push(picture.final(edges));

  // filter edges too close too each other (like reall really close ~0.0001px)
  return { edges: edges.filter((e) => geo.toDistance(e.a, e.b) > 1e-6), log };

  function mergeVoronoi(leftGroup: Group, rightGroup: Group): Group {
    const left = leftGroup.sites;
    const right = rightGroup.sites;

    const mergePicture = (list: Edge[], chain: Edge[], extra: Line[] = []): Step =>
      picture.merge(list, chain, left, right, cuts, extra);

    if (left.length === 1 && right.length === 1) {
      const bisector = findBisector(left[0], right[0]);
      cuts.pop();
      log.push(mergePicture(edges, [bisector]));
      addEdge(bisector);
      return { sites: [...left, ...right], hull: [left[0], right[0]] };
    }

    // bridges
    const upper = findBetterBridge(leftGroup.hull, rightGroup.hull, true);
    const lower = findBetterBridge(leftGroup.hull, rightGroup.hull, false);
    const bridges = picture.bridges(upper, lower);
    const untrimmed = edges.map(e => ({ ...e }))
    log.push(mergePicture(untrimmed, [], [...bridges, ...picture.hulls(leftGroup.hull, rightGroup.hull)]));

    // walk down from the upper bridge to the lower one
    const chain: Edge[] = [];
    let [l, r] = upper;
    let start = findBisector(l, r).a;

    // case one vertex much problem
    const sitesTouching = (start: Point, vertex: Point): Point[] => {
      const isAtVertex = (p: Point): boolean => geo.toDistance(p, vertex) < 1e-6;
      const found = [start];
      for (let i = 0; i < found.length; i++) {
        for (const e of edgesOf.get(found[i]) ?? []) {
          const neighbour = walk.other(e, found[i]);
          const touches = isAtVertex(e.a) || isAtVertex(e.b);
          if (touches && !found.includes(neighbour)) found.push(neighbour);
        }
      }
      return found;
    };

    // pick pair from top to bottm
    const pickNextPair = (vertex: Point): [Point, Point] => {
      const leftSites = sitesTouching(l, vertex);
      const rightSites = sitesTouching(r, vertex);
      const allSites = [...leftSites, ...rightSites];
      for (const newL of leftSites) {
        for (const newR of rightSites) {
          if (newL === l && newR === r) continue;
          const { a, b } = findBisector(newL, newR);
          const length = Math.hypot(b.x - a.x, b.y - a.y);
          const howFarAhead = (s: Point): number =>
            ((b.x - a.x) * (s.x - vertex.x) + (b.y - a.y) * (s.y - vertex.y)) / length;
          const nobodyCloser = allSites.every((s) => howFarAhead(s) <= howFarAhead(newL) + 1e-6);
          if (nobodyCloser) return [newL, newR];
        }
      }
      return [l, r];
    };

    for (let guard = 0; guard < 1000; guard++) {
      const bis = findBisector(l, r);

      if (l === lower[0] && r === lower[1]) {
        chain.push({ a: start, b: bis.b, pair: { p: l, q: r } });
        break;
      }

      // first hit (a left and a right edge can be hit at the same point)
      let hits: { point: Point; t: number; edge: Edge }[] = [];
      const tie = 1e-6 / Math.hypot(bis.b.x - start.x, bis.b.y - start.y); // 1e-6 px along the walk
      for (const e of [...(edgesOf.get(l) ?? []), ...(edgesOf.get(r) ?? [])]) {
        // edges ending at start were just cut there, not a new hit
        if (geo.toDistance(e.a, start) < 1e-12 || geo.toDistance(e.b, start) < 1e-12) continue;
        const c = walk.crossing(start, bis.b, e.a, e.b);
        if (!c) continue;
        if (hits.length === 0 || c.t < hits[0].t - tie) hits = [{ ...c, edge: e }];
        else if (c.t <= hits[0].t + tie) hits.push({ ...c, edge: e });
      }
      if (hits.length === 0) {
        console.warn("walk found no hit", l, r);
        break;
      }
      const hit = hits[0];

      chain.push({ a: start, b: hit.point, pair: { p: l, q: r } });

      // cut each hit edge at the hit point: the end lying more on the other site's side goes
      for (const { edge: e } of hits) {
        const own = walk.touches(e, l) ? l : r;
        const opp = own === l ? r : l;
        const sideA = geo.toDistance(e.a, opp) - geo.toDistance(e.a, own);
        const sideB = geo.toDistance(e.b, opp) - geo.toDistance(e.b, own);
        if (sideA < sideB) e.a = hit.point;
        else e.b = hit.point;
      }
      [l, r] = pickNextPair(hit.point);
      start = hit.point;
    }

    // erase what is left on the wrong side of the chain
    const isWrongSide = (e: Edge): boolean => {
      const mid = geo.midpoint(e.a, e.b);
      const others = left.includes(e.pair.p) ? right : left;
      return others.some((s) => geo.toDistance(mid, s) < geo.toDistance(mid, e.pair.p) - 1e-9);
    };
    for (let i = edges.length - 1; i >= 0; i--) {
      const e = edges[i];
      if ((
        left.includes(e.pair.p)
        || right.includes(e.pair.p))
        && isWrongSide(e)) {
        edges.splice(i, 1);
        for (const s of [e.pair.p, e.pair.q]) {
          const list = edgesOf.get(s)!;
          list.splice(list.indexOf(e), 1);
        }
      }
    }

    const collinear = upper[0] === lower[0] && upper[1] === lower[1];
    const hull = collinear ?
      [left[0], right[right.length - 1]]
      : mergeHull(leftGroup.hull, rightGroup.hull, upper, lower);

    log.push(mergePicture(untrimmed, chain, bridges));
    cuts.pop();
    log.push(mergePicture(edges, chain, picture.mergedHull(hull)));
    
    for (const e of chain) addEdge(e);

    return { sites: [...left, ...right], hull };
  }
}

export type { Result };
export { solveVoronoi };
