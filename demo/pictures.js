// The small pictures under the score. Each is drawn from the engine's answers,
// so it shows the events on the page, never an example of its own.

const SVG = 'http://www.w3.org/2000/svg';
const WIDTH = 200;
const HEIGHT = 100;
const MIDDLE = HEIGHT / 2;
const WIDEST = 40;
const MARK = 5;
const FRAME = 60;

const shape = (name, attributes, ...children) => {
  const node = document.createElementNS(SVG, name);
  Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
  node.append(...children);
  return node;
};
const drawing = (width, ...shapes) => shape('svg', { viewBox: `0 0 ${width} ${HEIGHT}`, preserveAspectRatio: 'xMinYMax', 'aria-hidden': 'true' }, ...shapes);
const line = (x1, y1, x2, y2, className = 'axis') => shape('line', { x1, y1, x2, y2, class: className });
const bar = (x, y, width, height, className) => shape('rect', { x, y, width, height, class: className });
const side = points => (points < 0 ? 'loss' : 'gain');

// The log: every event on a line of days, today at the right; a reward stands
// above the line and a penalty hangs below it, as tall as its points when new.
export const logPicture = (events, kinds, longest) => {
  const heaviest = Math.max(...[...kinds.values()].map(k => Math.abs(k.weight)));
  const place = days => (WIDTH - 2 * MARK) * (1 - days / longest);
  const mark = ([type, days]) => {
    const { weight } = kinds.get(type);
    const height = (Math.abs(weight) / heaviest) * (MIDDLE - 8);
    return bar(place(days), weight < 0 ? MIDDLE : MIDDLE - height, MARK, height, side(weight));
  };
  return drawing(WIDTH, line(0, MIDDLE, WIDTH, MIDDLE), ...events.map(mark));
};

// One event's points over its window, falling to nothing, with a dot at today.
export const fadePicture = ([type, days], kinds) => {
  const { window: life, weight } = kinds.get(type);
  const age = Math.min(days / life, 1);
  const top = weight < 0 ? HEIGHT - 8 : 8;
  const x = age * (WIDTH - 24) + 8;
  const y = top + (MIDDLE - top) * age;
  return drawing(
    WIDTH,
    shape('path', { d: `M8 ${MIDDLE}V${top}L${WIDTH - 16} ${MIDDLE}Z`, class: 'fade' }),
    line(0, MIDDLE, WIDTH, MIDDLE),
    line(x, MIDDLE, x, y, 'reach'),
    shape('circle', { cx: x, cy: y, r: 6, class: 'now' }));
};

// The sum: from the base, each part starts where the last one stopped.
export const sumPicture = ({ impacts, cap_adjustment: cap }) => {
  const points = [...impacts.map(i => i.points), ...(cap ? [cap] : [])];
  const levels = points.reduce((seen, p) => [...seen, seen.at(-1) + p], [0]);
  const highest = Math.max(...levels, 1);
  const span = highest - Math.min(...levels);
  const y = level => 8 + ((highest - level) / span) * (HEIGHT - 16);
  const step = Math.min((WIDTH - 40) / Math.max(points.length, 1), WIDEST);
  const bars = points.map((p, i) =>
    bar(20 + i * step, Math.min(y(levels[i]), y(levels[i + 1])), step, Math.abs(y(levels[i]) - y(levels[i + 1])), side(p)));
  return drawing(WIDTH, line(0, y(0), WIDTH, y(0)), ...bars, line(20 + points.length * step, y(levels.at(-1)), 40 + points.length * step, y(levels.at(-1)), 'total'));
};

// How much of an event's first points are left, against a frame of them all.
export const leftPicture = (points, weight) => {
  const height = (Math.abs(points / weight)) * (HEIGHT - 4);
  return drawing(
    FRAME + 4,
    shape('rect', { x: 2, y: 2, width: FRAME, height: HEIGHT - 4, class: 'frame' }),
    bar(2, HEIGHT - 2 - height, FRAME, height, side(weight)));
};
