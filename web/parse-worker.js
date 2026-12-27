import { normalize, plain, wanted, requirements } from './engine.js';
self.onmessage = ({ data: { source, board, data, prefs } }) => {
  try {
    const all = normalize(source, board, data, plain);
    const jobs = all.filter(
      (j) =>
        wanted(j, prefs) &&
        !(prefs.exclude || '')
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
          .some((term) => j.title.toLowerCase().includes(term)),
    );
    for (const j of jobs) j.req = requirements(j);
    self.postMessage({ jobs, total: all.length });
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
