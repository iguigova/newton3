// The page's live parts. demo/worker.js runs the repo's own Python on
// Pyodide, and demo/page.py answers for the engine; this file asks and draws,
// with demo/pictures.js for the small pictures.

import { fadePicture, leftPicture, logPicture, sumPicture } from './pictures.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const signed = n => `${n < 0 ? '−' : '+'}${Math.abs(n).toFixed(2)}`;

// One call into the worker: page.py's function NAME with ARGS, answered in turn.
const worker = new Worker('demo/worker.js', { type: 'module' });
const waiting = new Map();
let calls = 0;
worker.onmessage = ({ data: { id, result, error } }) => {
  const { resolve, reject } = waiting.get(id);
  waiting.delete(id);
  if (error === undefined) resolve(result); else reject(new Error(error));
};
// The worker itself did not start, such as when Pyodide cannot be fetched, so
// no call will ever be answered.
worker.onerror = () => {
  waiting.forEach(({ reject }) => reject(new Error('Python could not be fetched')));
  waiting.clear();
};
const call = (name, ...args) => new Promise((resolve, reject) => {
  const id = ++calls;
  waiting.set(id, { resolve, reject });
  worker.postMessage({ id, name, args });
});

// The most terms a sum holds and still fits the page in large figures.
const LARGE_TERMS = 5;

// The sum as a row of parts: the base, each event, the cap when it bites, and
// the score they come to.
const term = (part, figure, note) => el('li', {}, el('span', { className: 'part' }, part), el('b', {}, figure), el('i', {}, note));
const ago = days => (days < 0.5 ? 'today' : `${days.toFixed(0)} day${Math.round(days) === 1 ? '' : 's'} ago`);
const terms = ({ base, impacts, cap_adjustment: cap, score, tier }) => [
  term('Everyone', String(base), 'where a score starts'),
  ...impacts.map(i => term(i.name.replaceAll('_', ' '), signed(i.points), ago(i.days))),
  ...(cap ? [term('Reward cap', signed(cap), 'rewards stop here')] : []),
  Object.assign(term(tier, String(score), 'the score'), { className: 'total' }),
];

// The ranking: each person with their score, and a tick on whoever gets the space.
const place = ({ user, score, allocated }) => el('div', { className: allocated ? 'first' : '' },
  el('span', {}, user), el('b', {}, String(score)), el('span', {}, ...(allocated ? ['✓', el('span', { className: 'sr' }, ' gets the space')] : [])));
const drawAllocation = ranked => {
  $('ranked').replaceChildren(...ranked.map(place));
  $('reason').textContent = `${ranked[1].user}: ${ranked[1].reason}.`;
};

const drawAge = (title, picture, figure, note) =>
  el('div', {}, el('h3', {}, title), picture, el('b', {}, figure), el('p', {}, note));

// Every picture's outline, in place until the engine answers.
const drawOutlines = () => {
  const plain = new Map([['any', { window: 1, weight: 1 }]]);
  $('log').replaceChildren(logPicture([], plain, 1));
  $('fade').replaceChildren(fadePicture(['any', 0], plain));
  $('adding').replaceChildren(sumPicture({ impacts: [] }));
  $('ranked').replaceChildren(...['first', 'second', 'third'].map(user => place({ user, score: '–' })));
  $('reason').textContent = 'Why the space went to someone else.';
  $('ages').replaceChildren(...['Today', 'Half way', 'At the end'].map(title => drawAge(title, leftPicture(0, 1), '–', 'its points')));
};

// The same event on its first day, half way through its window and at the end.
const drawAges = async (kind, config) => {
  const ages = [['Today', 0], ['Half way', kind.window / 2], ['At the end', kind.window]];
  const answers = await Promise.all(ages.map(([, days]) => call('score', { config, events: [[kind.type, days]] })));
  $('fading').textContent = `One ${kind.name.replaceAll('_', ' ')} as it gets older`;
  $('ages').replaceChildren(...ages.map(([title, days], i) => {
    const points = answers[i].impacts[0]?.points ?? 0;
    return drawAge(title, leftPicture(points, kind.weight), points ? signed(points) : '0', days ? `${days} days later` : 'the day it happens');
  }));
};

// The highest score the policy allows, against where the top tier starts.
const drawReach = ({ base, reward_cap: cap }, [floor, tier]) => {
  const highest = base + cap;
  $('reach').textContent = highest < floor
    ? `Not under this policy. Everyone starts at ${base} and rewards add ${cap} at most, so ${highest} is as high as it goes. ${tier} starts at ${floor}.`
    : `Under this policy, yes. Rewards can take a score from ${base} to ${highest}, and ${tier} starts at ${floor}.`;
};

// The engine: a list of events, each a type and a number of days ago, and
// the tenant policy; every change asks the engine for the score again, and
// only the answer to the latest change is drawn.
const engine = policy => {
  const kinds = new Map(policy.events.map(e => [e.type, e]));
  const longest = Math.max(...policy.events.map(e => e.window));
  const config = { ...policy.config };
  let events = [];
  let whose = '';
  let latest = 0;

  const drawSteps = (result, ranked) => {
    $('log').replaceChildren(logPicture(events, kinds, longest));
    $('fade').replaceChildren(...events.slice(0, 1).map(e => fadePicture(e, kinds)));
    $('adding').replaceChildren(sumPicture(result));
    drawAllocation(ranked);
    drawReach(config, policy.tiers[0]);
  };

  const draw = async () => {
    const asked = ++latest;
    const [result, ranked] = await Promise.all([
      call('score', { config, events }),
      call('allocation', { config, users: { ...policy.users, [whose]: events } })]);
    if (asked !== latest) return;
    drawSteps(result, ranked);
    const sum = terms(result);
    $('parts').replaceChildren(...sum);
    $('parts').classList.toggle('many', sum.length > LARGE_TERMS);
    $('flag').textContent = result.force_last
      ? `Ranked last whatever the score: ${config.offence_override} or more offences in the override window.` : '';
    const parts = [`base ${result.base}`, ...result.impacts.map(i => signed(i.points))];
    if (result.cap_adjustment) parts.push(`${signed(result.cap_adjustment)} cap`);
    const gone = events.length - result.impacts.length;
    $('sum').textContent = `${parts.join(' ')} = ${result.raw.toFixed(2)} → ${result.score}`
      + (result.raw < result.floor ? ` (the floor is ${result.floor})` : '')
      + (gone ? `. ${gone === 1 ? 'One event is' : `${gone} events are`} past its window and adds nothing.` : '.');
  };

  const row = (event, index) => {
    const [type, days] = event;
    const select = el('select', {},
      ...[...kinds.values()].map(k => el('option', { value: k.type, selected: k.type === type }, k.name)));
    select.setAttribute('aria-label', `Event ${index + 1}`);
    select.addEventListener('change', () => { event[0] = select.value; draw(); });
    const output = el('output', {}, `${days} d`);
    const slider = el('input', { type: 'range', min: 0, max: longest, step: 1, value: days });
    slider.setAttribute('aria-label', `Event ${index + 1}, days ago`);
    slider.addEventListener('input', () => { event[1] = +slider.value; output.textContent = `${slider.value} d`; draw(); });
    const remove = el('button', { type: 'button', className: 'remove', title: 'Remove this event' }, '×');
    remove.setAttribute('aria-label', `Remove event ${index + 1}`);
    remove.addEventListener('click', () => { events.splice(index, 1); show(); });
    return el('li', {}, select, slider, output, remove);
  };

  const show = () => {
    $('events').replaceChildren(...(events.length
      ? events.map(row) : [el('li', { className: 'empty' }, 'No events: the score is the base.')]));
    draw();
  };

  const pick = (button, list) => {
    events = list.map(e => [...e]);
    whose = button.textContent.includes(' ') ? 'carpooler' : button.textContent;
    $('whose').textContent = button.textContent.includes(' ') ? 'Five carpools, so the cap bites' : `${button.textContent[0].toUpperCase()}${button.textContent.slice(1)}’s score`;
    for (const b of $('presets').children) b.setAttribute('aria-pressed', String(b === button));
    show();
  };
  const presets = Object.entries(policy.users);
  const fiveCarpools = Array.from({ length: 5 }, (_, i) => ['CARPOOL', i + 1]);
  $('presets').replaceChildren(...[...presets, ['five carpools, so the cap bites', fiveCarpools]].map(([name, list]) => {
    const button = el('button', { type: 'button' }, name);
    button.addEventListener('click', () => pick(button, list));
    return button;
  }));

  $('add').replaceChildren(...[...kinds.values()].map(k => {
    const button = el('button', { type: 'button' }, `+ ${k.name} (${k.weight > 0 ? '+' : '−'}${Math.abs(k.weight)}, ${k.window} d)`);
    button.addEventListener('click', () => { events.push([k.type, 0]); show(); });
    return button;
  }));

  const field = (key, label, step, optional) => {
    const input = el('input', { type: 'number', min: optional ? 1 : 0, step, value: config[key] ?? '' });
    input.addEventListener('input', () => {
      const value = input.value === '' ? null : +input.value;
      if (value === null && !optional) return;
      if (value !== null && (Number.isNaN(value) || value < +input.min)) return;
      config[key] = value;
      draw();
    });
    return el('label', {}, label, input);
  };
  $('policy').replaceChildren(
    field('base', 'Base', 1), field('reward_cap', 'Reward cap', 1), field('floor', 'Floor', 1),
    field('escalation', 'Escalation', 0.1), field('offence_override', 'Offences to rank last (blank: off)', 1, true));

  pick($('presets').children[presets.findIndex(([name]) => name === 'bob')], policy.users.bob);
  return drawAges(policy.events.toSorted((a, b) => b.weight - a.weight)[0], config);
};

// The commands: each runs the repo's own module, as `python -m` would.
const commands = () => {
  const buttons = [...$('commands').querySelectorAll('button')];
  const go = async button => {
    const argv = JSON.parse(button.dataset.run);
    const line = `$ python -m ${argv.join(' ')}`;
    buttons.forEach(b => { b.disabled = true; b.setAttribute('aria-pressed', String(b === button)); });
    $('out').textContent = `${line}\nRunning${argv[0] === 'pytest' ? '. The tests take a while' : ''}…`;
    try {
      $('out').textContent = `${line}\n${await call('run', argv)}`;
    } catch (e) {
      $('out').textContent = `${line}\nIt did not run: ${e.message}`;
    }
    buttons.forEach(b => { b.disabled = false; });
  };
  buttons.forEach(b => b.addEventListener('click', () => go(b)));
  return go(buttons[0]);
};

drawOutlines();
call('policy').then(policy => {
  $('status').hidden = true;
  $('engine').hidden = false;
  return Promise.all([engine(policy), commands()]);
}).catch(e => { $('status').textContent = `The engine did not load: ${e.message}.`; });
