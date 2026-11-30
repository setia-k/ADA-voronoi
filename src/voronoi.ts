import { CANVAS_HEIGHT, geo, type Point } from "./geometry.ts";
import type { Dot, Line } from "./renderer.ts";

type Step = { lines: Line[]; dots?: Dot[] };
type Edge = { a: Point, b: Point, pair: { p: Point; q: Point } };
type Result = { edges: Edge[]; log: Step[] };
type Group = { sites: Point[], hull: Point[] }
type Cut = { x: number; depth: number };

// cut line color by depth, none of these are used elsewhere in the pictures
const CUT_COLORS = ["saddlebrown", "deeppink", "olive", "goldenrod", "indigo"];

// smoll helpers
const wrap = (i: number, length: number) => (i + length) % length;
// 

function findBisector(p: Point, q: Point): Edge {
  const INFINITE = 10000000; // far outside the canvas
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
  // point where segment p1 p2 crosses p3 p04, t = how far along p1 p2
  crossing(p1: Point, p2: Point, p3: Point, p4: Point): { point: Point; t: number } | null {
    const d1 = { x: p2.x - p1.x, y: p2.y - p1.y };
    const d2 = { x: p4.x - p3.x, y: p4.y - p3.y };
    const denom = d1.x * d2.y - d1.y * d2.x;
    if (denom === 0) return null;
    const w = { x: p3.x - p1.x, y: p3.y - p1.y };
    const t = (w.x * d2.y - w.y * d2.x) / denom;
    const u = (w.x * d1.y - w.y * d1.x) / denom;
    if (t < 0 || t > 1 || u < 0 || u > 1) return null;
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

  // cuts waiting for their merge, the last one is being processed (thick)
  const cuts: Cut[] = [];
  const cutLines = (): Line[] =>
    cuts.map((c, k) => ({
      a: { x: c.x, y: 0 },
      b: { x: c.x, y: CANVAS_HEIGHT },
      color: CUT_COLORS[c.depth % CUT_COLORS.length],
      width: k === cuts.length - 1 ? 4 : 2,
    }));

  // divide, solve, merge
  function solve(sites: Point[], depth: number): Group {
    if (sites.length === 1) return { sites, hull: [sites[0]] };

    const mid = Math.ceil(sites.length / 2);
    const left = sites.slice(0, mid);
    const right = sites.slice(mid);
    cuts.push({ x: (left[mid - 1].x + right[0].x) / 2, depth });
    log.push({
      lines: [...edges.map((e) => ({ a: e.a, b: e.b, color: "lightgray" })), ...cutLines()],
      dots: [...left.map((p) => ({ p, color: "red" })), ...right.map((p) => ({ p, color: "blue" }))],
    });

    return mergeVoronoi(solve(left, depth + 1), solve(right, depth + 1));
  }

  if (points.length > 0) solve([...points].sort(geo.byXThenY), 0);

  // final diagram in black
  if (log.length > 0) log.push({ lines: edges.map((e) => ({ a: e.a, b: e.b, color: "black" })) });

  return { edges, log };

  function mergeVoronoi(leftGroup: Group, rightGroup: Group): Group {
    const left = leftGroup.sites;
    const right = rightGroup.sites;

    // left diagram red, right diagram blue, other groups gray, new chain purple
    function picture(list: Edge[], chain: Edge[], extra: Line[] = []): Step {
      return {
        lines: [
          ...list.map((e) => ({
            a: e.a,
            b: e.b,
            color: left.includes(e.pair.p) ? "red" : right.includes(e.pair.p) ? "blue" : "lightgray",
          })),
          ...chain.map((e) => ({ a: e.a, b: e.b, color: "purple" })),
          ...extra,
          ...cutLines(),
        ],
        dots: [...left.map((p) => ({ p, color: "red" })), ...right.map((p) => ({ p, color: "blue" }))],
      };
    }
    const hullLines = (hull: Point[], color: string): Line[] =>
      hull.map((p, k) => ({ a: p, b: hull[wrap(k + 1, hull.length)], color }));

    if (left.length === 1 && right.length === 1) {
      const bisector = findBisector(left[0], right[0]);
      cuts.pop();
      log.push(picture(edges, [bisector]));
      addEdge(bisector);
      return { sites: [...left, ...right], hull: [left[0], right[0]] };
    }

    // bridges
    const upper = findBetterBridge(leftGroup.hull, rightGroup.hull, true);
    const lower = findBetterBridge(leftGroup.hull, rightGroup.hull, false);
    const bridges: Line[] = [
      { a: upper[0], b: upper[1], color: "green" },
      { a: lower[0], b: lower[1], color: "green" },
    ];
    const untrimmed = edges.map(e => ({ ...e }))
    log.push(
      picture(
        untrimmed,
        [],
        [...bridges, ...hullLines(leftGroup.hull, "orange"),
        ...hullLines(rightGroup.hull, "cyan")]
      ));

    // walk down from the upper bridge to the lower one
    const chain: Edge[] = [];
    let [l, r] = upper;
    let start = findBisector(l, r).a;

    for (let guard = 0; guard < 1000; guard++) {
      const bis = findBisector(l, r);

      if (l === lower[0] && r === lower[1]) {
        chain.push({ a: start, b: bis.b, pair: { p: l, q: r } });
        break;
      }

      // first hit (a left and a right edge can be hit at the same point)
      let hits: { point: Point; t: number; edge: Edge }[] = [];
      for (const e of [...(edgesOf.get(l) ?? []), ...(edgesOf.get(r) ?? [])]) {
        const c = walk.crossing(start, bis.b, e.a, e.b);
        if (!c || c.t <= 1e-9) continue;
        if (hits.length === 0 || c.t < hits[0].t - 1e-12) hits = [{ ...c, edge: e }];
        else if (c.t <= hits[0].t + 1e-12) hits.push({ ...c, edge: e });
      }
      if (hits.length === 0) {
        console.warn("walk found no hit", l, r);
        break;
      }
      const hit = hits[0];

      chain.push({ a: start, b: hit.point, pair: { p: l, q: r } });

      // cut each hit edge at the hit point, then step to the site behind it
      let [nextL, nextR] = [l, r];
      for (const { edge: e } of hits) {
        const own = walk.touches(e, l) ? l : r;
        const opp = own === l ? r : l;

        if (geo.toDistance(e.a, opp) < geo.toDistance(e.a, own)) e.a = hit.point;
        else e.b = hit.point;

        if (walk.touches(e, l)) nextL = walk.other(e, l);
        else nextR = walk.other(e, r);
      }
      [l, r] = [nextL, nextR];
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

    log.push(picture(untrimmed, chain, bridges));
    cuts.pop();
    log.push(picture(edges, chain, hullLines(hull, "green")));
    
    for (const e of chain) addEdge(e);

    return { sites: [...left, ...right], hull };
  }
}

export type { Step, Result };
export { solveVoronoi };
