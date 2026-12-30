// Long work in the worker, for tools and file formats: done in slices, with progress, and stopped
// when a person asks for it or when the document changes under it. The page starts it, see work.js.

import { Doc } from './doc.js';
import { Blood } from './engine.js';
import { Parts } from './parts.js';

const SLICE = 8;                 // milliseconds of work between two turns for others
const TELL = 60;                 // milliseconds between two reports of progress
// Numbers of core/marks.blood.
const MEANINGS = { added: 1, removed: 2, changed: 4, attention: 8 };

class Job {
  constructor(jobs, { id, doc }) {
    this.jobs = jobs;
    this.id = id;
    this.needsDoc = doc;
    this.over = '';              // why it has to end: 'hand', 'changed' or 'crash'
    this.since = this.told = performance.now();
    this.moves = [];
  }

  // The core with the open document, and the one with what is on the map. They differ after `show`.
  get engine() { return this.jobs.engine(); }
  get map() { return this.jobs.map(); }
  // One more core, for a document that is not shown.
  core() { return this.jobs.core(); }
  get doc() { return (this.reader ??= new Doc(this.engine)); }

  // True when others should have a turn. Cheap enough to ask for every value.
  get due() { return this.over !== '' || performance.now() - this.since > SLICE; }
  // Gives them one, if it is time. Call it often. It throws when the job has to end.
  async turn(share) {
    if (this.over) throw new Error(this.over);
    const now = performance.now();
    if (now - this.since <= SLICE) return;
    if (share !== undefined && now - this.told > TELL) { this.told = now; this.jobs.say('job', { id: this.id, share }); }
    await this.jobs.breathe();
    if (this.over) throw new Error(this.over);
    this.since = performance.now();
  }

  finish(why) { this.over ||= why; this.halt?.(); }

  // Runs `call` of alone.js of a format, tool or view in a worker of its own. For code by others that
  // cannot pause: the map goes on meanwhile, and stopping ends that worker. It cannot see the document.
  // The page starts it, because on disk Safari starts no worker from a worker.
  async alone(part, call, args, move = []) {
    const { port1, port2 } = new MessageChannel(), { id } = this;
    try {
      return await new Promise((go, fail) => {
        this.halt = (why) => fail(new Error(this.over || why));
        if (this.over) this.halt();
        port1.onmessage = ({ data: { done, failed } }) => (failed ? fail(Object.assign(new Error(failed.text), { fault: failed.fault })) : go(done));
        port1.postMessage({ call, args }, move);
        this.jobs.say('alone', { id, part, port: port2 }, [port2]);
      });
    } finally { this.halt = null; this.jobs.say('alone', { id }); port1.close(); }
  }

  // Hands over something before the end.
  tell(data) { this.jobs.say('job', { id: this.id, part: data }, this.moves.splice(0)); }
  // Bytes that go to the page without being copied. This side cannot use them afterwards.
  move(bytes) { this.moves.push(bytes.buffer ?? bytes); return bytes; }

  // Marks values on the map, by meaning, and takes away what was marked before.
  mark(groups) {
    this.map.marksClear();
    for (const [name, values] of Object.entries(groups)) this.map.marksPut(Uint32Array.from(values), MEANINGS[name]);
    this.map.marksShow();
    this.jobs.marked();
  }

  // Puts other JSON on the map until the tool closes or `back` is called. It can be looked at and
  // searched, but not changed. `home[i]` is the value of the open document that its value `i` stands
  // for, or NONE, so that the cards of both can slide. `places`: see guest.js.
  show(json, about) { return this.jobs.show(json, about, (share) => this.turn(share)); }
  back() { this.jobs.back(); }

  // Parts, unpacked on first use.
  bytes(name) { return this.jobs.parts.bytes(name); }
  script(name, called) { return this.jobs.parts.script(name, called); }
  blood(name) { return this.jobs.parts.once(`blood ${name}`, async () => Blood.start(await this.bytes(`parts/${name}.wasm`))); }
  // For WebAssembly that is not the core. Without this, a fault in it would restart the core.
  outside(run) {
    try { return run(); } catch (error) { throw new Error(`It stopped inside: ${error.message}`); }
  }
}

export class Jobs {
  // `engine` answers the core with the open document, `map` the one on the map, `marked` runs after
  // marks were set.
  constructor({ say, breathe, engine, map, core, show, back, marked }) {
    Object.assign(this, { say, breathe, engine, map, core, show, back, marked });
    this.running = new Map();
    this.early = new Set();      // stopped before they began
    this.coming = new Map();
    const want = (name, script) => new Promise((go) => { const key = `${script} ${name}`; this.coming.set(key, [...(this.coming.get(key) ?? []), go]); say('want', { key, name, script }); });
    this.parts = new Parts((name) => want(name, false));
    const own = this.parts.address;
    this.parts.address = async (name) => await want(name, true) || own.call(this.parts, name);
  }

  // A part has come from the page.
  arrived({ key, data }) { const all = this.coming.get(key) ?? []; this.coming.delete(key); for (const go of all) go(data); }

  async run(m) {
    const job = new Job(this, m);
    if (this.early.delete(m.id)) { this.refuse(m, 'hand'); return; }
    this.running.set(m.id, job);
    try {
      if (m.doc) {
        const facts = this.engine().facts();
        if (!facts.ready) throw new Error('No map is open');
        if (facts.broken) throw new Error('The source has a mistake. Fix it first.');
      }
      const module = await this.parts.code(m.part);
      if (job.over) throw new Error(job.over);
      const done = await module[m.call](job, m.args);
      if (job.over) throw new Error(job.over);
      this.say('job', { id: m.id, done }, job.moves);
    } catch (error) {
      const crash = error instanceof WebAssembly.RuntimeError;
      this.say('job', { id: m.id, failed: { text: String(error?.message ?? error), stopped: job.over || (crash ? 'crash' : ''), fault: error?.fault ?? null } });
      if (crash) throw error;
      if (!job.over && !error?.fault) console.warn(error);
    } finally { this.running.delete(m.id); }
  }

  stop(id) { const job = this.running.get(id); if (job) job.finish('hand'); else this.early.add(id); }
  // A worker of `alone` could not start, or broke.
  broke({ id, text }) { this.running.get(id)?.halt?.(`It stopped inside: ${text}`); }
  // Ends what works on the document.
  end(why) { for (const job of this.running.values()) if (job.needsDoc || why === 'crash') job.finish(why); }
  // Answers a job that never began.
  refuse(m, why) { this.say('job', { id: m.id, failed: { text: why, stopped: why, fault: null } }); }
}

