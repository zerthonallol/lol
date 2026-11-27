// "Willow Circus" fairground — the map is built from scratch out of readable stamps.
//
// Legend (every cell is S x S metres):
//   #  fairground fence (striped canvas)     %  inner partition (blue/gold canvas)
//   B  building wall (painted planks)        ,  roofed building floor
//   .  open ground                           U  big-top canvas wall + bleachers (round, drawn by circus.ts)
//   Q  solid decoration (pole, booth, wagon, carousel ...) drawn by circus.ts
//   M  mirror wall                           D  operator-room door
//   H  locker  T  hide-under table  A  arcade  1 2 3  fuse boxes
//   E  exhibit case  K  body  W  ringmaster radio  P  player start  X  exit gate

export const S = 3;
export const WALL_H = 4.2;
export const COLS = 40;
export const ROWS = 30;

type Ch = string;
const g: Ch[][] = Array.from({ length: ROWS }, () => Array<Ch>(COLS).fill("."));
const put = (c: number, r: number, ch: Ch) => { g[r][c] = ch; };
const rect = (c0: number, r0: number, c1: number, r1: number, ch: Ch) => {
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) put(c, r, ch);
};
/** Walled, roofed building. `doors` punch openings in the wall. */
const building = (c0: number, r0: number, c1: number, r1: number, doors: [number, number][]) => {
  rect(c0, r0, c1, r1, "B");
  rect(c0 + 1, r0 + 1, c1 - 1, r1 - 1, ",");
  for (const [c, r] of doors) put(c, r, ",");
};

// ---------- fence around the whole fairground ----------
for (let c = 0; c < COLS; c++) { put(c, 0, "#"); put(c, ROWS - 1, "#"); }
for (let r = 0; r < ROWS; r++) { put(0, r, "%"); put(COLS - 1, r, "%"); } // blue/gold canvas on the east & west sides

// ---------- the Grand Big Top (round tent in the middle) ----------
export const BIG_TOP = { c: 20, r: 12, R: 6.4 }; // centre + wall radius, in cells
const arenaMax = BIG_TOP.R - 1.0; // cells whose far corner is inside this are open arena
for (let r = 1; r < ROWS - 1; r++)
  for (let c = 1; c < COLS - 1; c++) {
    const d = [[c, r], [c + 1, r], [c, r + 1], [c + 1, r + 1]].map(([x, y]) => Math.hypot(x - BIG_TOP.c, y - BIG_TOP.r));
    const far = Math.max(...d), near = Math.min(...d);
    if (far <= arenaMax) continue;
    if (near >= BIG_TOP.R + 0.05) continue;
    const doorway = c === 19 || c === 20 || r === 11 || r === 12; // four 2-cell entrances
    put(c, r, doorway ? "." : "U");
  }
put(17, 9, "Q"); put(22, 14, "Q");   // king poles
put(17, 15, "T"); put(23, 9, "T");   // prop trunks to hide behind

// ---------- BACKSTAGE (top-left): bodies of the missing staff + ringmaster radio ----------
building(1, 1, 12, 8, [[6, 8], [7, 8], [12, 5]]);
put(3, 3, "K"); put(9, 6, "K"); put(4, 6, "T"); put(11, 3, "W");

// ---------- OPERATOR / RINGMASTER'S OFFICE (locked, east of the alley) ----------
building(14, 1, 18, 4, []);
put(14, 2, "D");
export const OP_ROOM = { c0: 15, r0: 2, c1: 17, r1: 3 };

// ---------- FREAK SHOW (top-right) ----------
building(27, 1, 38, 8, [[31, 8], [32, 8], [27, 4]]);
for (const c of [29, 32, 35]) put(c, 2, "E");
for (const c of [30, 36]) put(c, 7, "E");
put(31, 5, "K"); put(36, 4, "K");

// ---------- MIRROR MAZE (left) ----------
const MAZE = [
  "MMMMM.MMMMM",
  "M.....M...M",
  "M.MMM.M.M.M",
  "M.M...M.M.M",
  "M.M.MMM.M.M",
  "M.M.....M.M",
  "M.MMMMMMM.M",
  "M.........M",
  "M.MMMMMMMMM",
  "M...M.....M",
  "MMM.M.MMM.M",
  "M...M...M.M",
  "MMMMM.MMMMM",
];
export const MAZE_AT = { c: 1, r: 10 };
MAZE.forEach((row, j) => [...row].forEach((ch, i) => put(MAZE_AT.c + i, MAZE_AT.r + j, ch)));
export const MAZE_CENTER = { c: 6, r: 16 };
export const DECOYS: [number, number][] = [[3, 17], [7, 15], [4, 20]];

// ---------- FUN HOUSE (right) with the Token Trial arcade ----------
building(29, 11, 38, 19, [[33, 19], [34, 19], [29, 15]]);
rect(30, 14, 35, 14, "B");  // zig-zag inner partitions
rect(32, 17, 37, 17, "B");
put(34, 12, "A"); put(37, 13, "T"); put(31, 18, "T");

// ---------- decoration: entrance arch, ticket booths, menagerie, midway, carousel ----------
export interface Decor { kind: string; c: number; r: number; label?: string; w?: number }
export const DECOR: Decor[] = [
  { kind: "archpillar", c: 18, r: 23 }, { kind: "archpillar", c: 21, r: 23 },
  { kind: "ticket", c: 16, r: 25, label: "TICKETS" }, { kind: "ticket", c: 23, r: 25, label: "TICKETS" },
  { kind: "wagon", c: 4, r: 25, label: "LIONS" }, { kind: "wagon", c: 7, r: 25, label: "TIGERS" }, { kind: "wagon", c: 10, r: 25, label: "BEARS" },
  { kind: "cage", c: 12, r: 27 }, { kind: "cage", c: 3, r: 27 },
  { kind: "booth", c: 28, r: 22, label: "RING TOSS" }, { kind: "booth", c: 36, r: 22, label: "STRONGMAN" },
  { kind: "booth", c: 28, r: 25, label: "COTTON CANDY" }, { kind: "booth", c: 37, r: 26, label: "POPCORN" },
  { kind: "carousel", c: 32, r: 25, w: 3 },
  { kind: "booth", c: 15, r: 20, label: "BALLOONS" }, { kind: "booth", c: 24, r: 20, label: "LEMONADE" },
  { kind: "cannon", c: 23, r: 3 },
  { kind: "pole", c: 17, r: 9 }, { kind: "pole", c: 22, r: 14 },
];
for (const d of DECOR) {
  if (d.kind === "carousel") rect(d.c - 1, d.r - 1, d.c + 1, d.r + 1, "Q");
  else if (d.kind !== "pole") put(d.c, d.r, "Q");
}

// ---------- gameplay anchors ----------
put(1, 9, "1"); put(38, 10, "2"); put(1, 25, "3");
export const START = { c: 20, r: 27 };
export const GHOST = { c: 18, r: 27 };
put(START.c, START.r, "P");
put(19, ROWS - 1, "X"); put(20, ROWS - 1, "X");

export const MAP: string[] = g.map((row) => row.join(""));

/** Neon / painted signs: x,z in metres (already world coordinates). */
export interface SignDef { text: string; color: string; x: number; z: number; ry: number; w: number }
const cx = (c: number) => (c + 0.5) * S;
export const SIGNS: SignDef[] = [
  { text: "MIRROR MAZE", color: "#5ad8ff", x: cx(8), z: 10 * S - 0.02, ry: Math.PI, w: 5 },
  { text: "FUN HOUSE", color: "#ff3b6b", x: cx(34), z: 11 * S - 0.02, ry: Math.PI, w: 6 },
  { text: "FREAK SHOW", color: "#ff7a2a", x: cx(35), z: 9 * S + 0.02, ry: 0, w: 5 },
  { text: "BACKSTAGE", color: "#ff3b3b", x: cx(3.5), z: 9 * S + 0.02, ry: 0, w: 5 },
  { text: "RINGMASTER", color: "#ffd23a", x: 13 * S + 0.02, z: cx(3), ry: Math.PI / 2, w: 5 },
  { text: "MENAGERIE", color: "#7dff6a", x: cx(7), z: ROWS * S - 0.02, ry: Math.PI, w: 5 },
  { text: "EXIT", color: "#ff2a1a", x: 20 * S, z: (ROWS - 1) * S - 0.02, ry: Math.PI, w: 3 },
];

/** Strings of pennant flags, in cell units: [c1, r1, c2, r2]. */
export const BUNTING: [number, number, number, number][] = [
  [1, 9.5, 38, 9.5], [1, 22, 15, 22], [24, 22, 38, 22], [13, 1, 13, 9],
  [19.5, 19, 19.5, 28], [26, 10, 33, 9.6], [14, 10, 12, 9.6], [38, 23, 38, 28],
];
/** Bulb garlands over the paths: [c1, r1, c2, r2, y]. */
export const GARLANDS: [number, number, number, number, number][] = [
  [1, 9.8, 20, 9.8, 3.9], [20, 9.8, 38, 9.8, 3.9], [19.4, 20, 19.4, 28, 3.7], [20.6, 20, 20.6, 28, 3.7], [13, 2, 13, 9, 3.7], [4, 23.6, 38, 23.6, 3.5],
];

export const insideTent = (x: number, z: number, pad = 0) =>
  Math.hypot(x - BIG_TOP.c * S, z - BIG_TOP.r * S) < (BIG_TOP.R - pad) * S;
