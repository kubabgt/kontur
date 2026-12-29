import { generate, peaks } from './terrain.js';
onmessage = ({ data: { id, n, opt } }) => {
  const t = generate(n, opt, p => postMessage({ id, p }));
  postMessage({ id, t, peaks: peaks(t, opt.seed) }, [t.h.buffer, t.flow.buffer]);
};
