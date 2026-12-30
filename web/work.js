// The page's side of long work, see jobs.js. `start` answers a promise with a `stop`. It fails with
// an error whose `stopped` says 'hand', 'changed' or 'crash' when the work did not come to an end.

export class Work {
  constructor({ ask, hears, parts }) {
    this.ask = ask;
    this.open = new Map();
    this.last = 0;
    // In a page on disk the worker of Safari runs only scripts whose address the page has made, and
    // the worker of Chromium only its own.
    const safari = navigator.vendor.startsWith('Apple') && origin === 'null';
    hears.want = async ({ key, name, script }) => {
      const data = script ? safari && await parts.address(name).catch(() => null) : await parts.fetch(name);
      ask({ t: 'part', key, data }, data?.buffer ? [data.buffer] : []);
    };
    this.parts = parts;
    // A worker of its own for a job, see `alone` in jobs.js. Without a part it has to go.
    const own = new Map();
    hears.alone = ({ id, part, port }) => {
      if (part) own.set(id, this.begin(part, port, (text) => ask({ t: 'alone-broke', id, text }))); else { own.get(id)?.(); own.delete(id); }
    };
    hears.job = (m) => {
      const mine = this.open.get(m.id);
      if (!mine) return;
      if ('share' in m) mine.share?.(m.share);
      else if ('part' in m) mine.heard?.(m.part);
      else {
        this.open.delete(m.id);
        if (m.failed) mine.fail(Object.assign(new Error(m.failed.text), { stopped: m.failed.stopped, fault: m.failed.fault })); else mine.go(m.done);
      }
    };
  }

  // Starts alone.js of a part in a worker of its own, which answers at `port`. Answers what ends it.
  begin(part, port, broke) {
    let end = null, over = false;
    this.parts.address(part).then((address) => {
      if (over) { URL.revokeObjectURL(address); return; }
      const worker = new Worker(address);
      end = () => { worker.terminate(); URL.revokeObjectURL(address); };
      worker.onerror = (e) => { e.preventDefault(); broke(e.message ?? 'the worker did not start'); };
      worker.postMessage(port, [port]);
    }).catch((error) => broke(error.message));
    return () => { over = true; end?.(); };
  }

  // The same for a tool that asks alone.js more than once, because it keeps something in its memory.
  // One question at a time. `end` stops it whatever it does, and an open question then never answers.
  own(part) {
    const { port1, port2 } = new MessageChannel();
    let fail = null;
    const end = this.begin(part, port2, (text) => fail?.(new Error(`It stopped inside: ${text}`)));
    return {
      ask: (call, args, move = []) => new Promise((go, no) => {
        fail = no;
        port1.onmessage = ({ data: { done, failed } }) => (failed ? no(Object.assign(new Error(failed.text), { fault: failed.fault })) : go(done));
        port1.postMessage({ call, args }, move);
      }),
      end() { end(); port1.close(); },
    };
  }

  // Runs `call` of a part in the worker. `doc` says that it reads the open document, so it waits
  // until that is read and ends when it changes. `move` lists buffers to hand over uncopied.
  start(part, call, args = {}, { doc = true, share, heard, move = [] } = {}) {
    const id = ++this.last;
    const answer = new Promise((go, fail) => { this.open.set(id, { go, fail, share, heard }); });
    this.ask({ t: 'job', id, part, call, args, doc }, move);
    answer.stop = () => { if (this.open.has(id)) this.ask({ t: 'job-stop', id }); };
    return answer;
  }
}
