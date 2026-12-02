import { type Edge, type Point, type Segment, CANVAS_HEIGHT, clipSegment } from "./geometry.ts";

type Line = {
  readonly a: Point;
  readonly b: Point;
  readonly color: string;
  readonly width?: number;
};

type Dot = {
  readonly p: Point;
  readonly color: string;
};

type Scene = {
  readonly sites: readonly Point[];
  readonly lines: readonly Line[];
  readonly dots?: readonly Dot[]; // colored sites, drawn over the black ones
};

const SITE_RADIUS = 3;
const DOT_RADIUS = 5; // sites in the current merge
const BACKGROUND = "#fff";
const SITE_COLOR = "#000";
// Lines are cut to the canvas first: canvas can't draw huge coordinates reliably.
const CLIP_MARGIN = 10;

function render(ctx: CanvasRenderingContext2D, scene: Scene): void {
  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

  for (const line of scene.lines) {
    const visible = clipSegment(line, CLIP_MARGIN);
    if (!visible) continue;
    ctx.strokeStyle = line.color;
    ctx.lineWidth = line.width ?? 1;
    ctx.beginPath();
    ctx.moveTo(visible.a.x, visible.a.y);
    ctx.lineTo(visible.b.x, visible.b.y);
    ctx.stroke();
  }

  ctx.fillStyle = SITE_COLOR;
  for (const site of scene.sites) {
    ctx.beginPath();
    ctx.arc(site.x, site.y, SITE_RADIUS, 0, 2 * Math.PI);
    ctx.fill();
  }

  for (const dot of scene.dots ?? []) {
    ctx.fillStyle = dot.color;
    ctx.beginPath();
    ctx.arc(dot.p.x, dot.p.y, DOT_RADIUS, 0, 2 * Math.PI);
    ctx.fill();
  }
}

// ---- Step pictures: what the stepper shows at each step ----

// one picture of the stepper (the sites are added by main)
type Step = { lines: Line[]; dots?: Dot[] };

// a divide line waiting for its merge
type Cut = { x: number; depth: number };

const COLORS = {
  left: "red", // left half of the merge: sites and diagram
  right: "blue", // right half
  idle: "lightgray", // edges outside the current merge
  chain: "purple", // the dividing chain (hyperplane)
  bridge: "green",
  leftHull: "orange",
  rightHull: "cyan",
  mergedHull: "green",
  final: "black",
};
// cut line color by depth, none of these are used elsewhere in the pictures
const CUT_COLORS = ["saddlebrown", "deeppink", "olive", "goldenrod", "indigo"];
const CUT_WIDTH = { active: 4, waiting: 2 };

const picture = {
  // the last cut is the one being processed (thick)
  cuts(cuts: Cut[]): Line[] {
    return cuts.map((c, k) => ({
      a: { x: c.x, y: 0 },
      b: { x: c.x, y: CANVAS_HEIGHT },
      color: CUT_COLORS[c.depth % CUT_COLORS.length],
      width: k === cuts.length - 1 ? CUT_WIDTH.active : CUT_WIDTH.waiting,
    }));
  },

  dots(left: Point[], right: Point[]): Dot[] {
    return [...left.map((p) => ({ p, color: COLORS.left })), ...right.map((p) => ({ p, color: COLORS.right }))];
  },

  divide(edges: Segment[], cuts: Cut[], left: Point[], right: Point[]): Step {
    return {
      lines: [...edges.map((e) => ({ a: e.a, b: e.b, color: COLORS.idle })), ...picture.cuts(cuts)],
      dots: picture.dots(left, right),
    };
  },

  // left diagram red, right diagram blue, other groups gray, new chain purple
  merge(edges: Edge[], chain: Segment[], left: Point[], right: Point[], cuts: Cut[], extra: Line[] = []): Step {
    const colorOf = (e: Edge): string =>
      left.includes(e.pair.p) ? COLORS.left : right.includes(e.pair.p) ? COLORS.right : COLORS.idle;
    return {
      lines: [
        ...edges.map((e) => ({ a: e.a, b: e.b, color: colorOf(e) })),
        ...chain.map((e) => ({ a: e.a, b: e.b, color: COLORS.chain })),
        ...extra,
        ...picture.cuts(cuts),
      ],
      dots: picture.dots(left, right),
    };
  },

  bridges(upper: [Point, Point], lower: [Point, Point]): Line[] {
    return [
      { a: upper[0], b: upper[1], color: COLORS.bridge },
      { a: lower[0], b: lower[1], color: COLORS.bridge },
    ];
  },

  hull(hull: Point[], color: string): Line[] {
    return hull.map((p, k) => ({ a: p, b: hull[(k + 1) % hull.length], color }));
  },

  hulls(leftHull: Point[], rightHull: Point[]): Line[] {
    return [...picture.hull(leftHull, COLORS.leftHull), ...picture.hull(rightHull, COLORS.rightHull)];
  },

  mergedHull(hull: Point[]): Line[] {
    return picture.hull(hull, COLORS.mergedHull);
  },

  final(edges: Segment[]): Step {
    return { lines: edges.map((e) => ({ a: e.a, b: e.b, color: COLORS.final })) };
  },
};

export type { Line, Dot, Scene, Step, Cut };
export { render, picture };
