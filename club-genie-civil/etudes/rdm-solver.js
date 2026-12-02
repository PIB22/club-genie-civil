/* Solveur RDM — poutres continues, méthode des éléments finis (Euler-Bernoulli)
   Unités : kN, m. y vers le haut. Charges positives vers le bas, moment appliqué positif = horaire. */
(function (root) {
  const COMBOS = {
    'ELU': { G: 1.35, Q: 1.5, label: 'ELU : 1,35 G + 1,5 Q' },
    'ELS': { G: 1.0, Q: 1.0, label: 'ELS : G + Q' },
    'BRUT': { G: 1.0, Q: 1.0, label: 'Charges non pondérées' }
  };
  function solve(s) {
    const EI = s.E * s.I * 0.01; // E (GPa) · I (cm⁴) → kN·m²
    const cb = COMBOS[s.combo] || COMBOS.BRUT;
    const f = n => (n === 'Q' ? cb.Q : cb.G);
    const clamp = x => Math.min(s.L, Math.max(0, +x));
    let xs = [0, s.L];
    s.supports.forEach(p => xs.push(clamp(p.x)));
    s.loads.forEach(l => { xs.push(clamp(l.a)); if (l.k === 'q') xs.push(clamp(l.b)); });
    xs.sort((a, b) => a - b);
    xs = xs.filter((x, i) => i === 0 || x - xs[i - 1] > 1e-9);
    const keyX = xs.slice();
    const mesh = [xs[0]];
    for (let i = 1; i < xs.length; i++) {
      const len = xs[i] - xs[i - 1], parts = Math.max(4, Math.ceil(len / (s.L / 24)));
      for (let t = 1; t <= parts; t++) mesh.push(xs[i - 1] + len * t / parts);
    }
    xs = mesh;
    const n = xs.length, nd = 2 * n;
    const idx = x => xs.findIndex(v => Math.abs(v - clamp(x)) < 1e-9);
    const K = Array.from({ length: nd }, () => new Array(nd).fill(0));
    const F = new Array(nd).fill(0);
    const els = [];
    for (let e = 0; e < n - 1; e++) {
      const L = xs[e + 1] - xs[e], c = EI / L ** 3;
      const k = [[12, 6 * L, -12, 6 * L], [6 * L, 4 * L * L, -6 * L, 2 * L * L], [-12, -6 * L, 12, -6 * L], [6 * L, 2 * L * L, -6 * L, 4 * L * L]].map(r => r.map(v => v * c));
      const el = { e, i: e, j: e + 1, L, k, w: 0, qf: [0, 0, 0, 0] };
      const xm = (xs[e] + xs[e + 1]) / 2;
      s.loads.forEach(l => {
        if (l.k === 'q' && xm > Math.min(l.a, l.b) && xm < Math.max(l.a, l.b)) el.w += l.v * f(l.n);
      });
      const w = el.w;
      el.qf = [w * L / 2, w * L * L / 12, w * L / 2, -w * L * L / 12];
      const d = [2 * e, 2 * e + 1, 2 * e + 2, 2 * e + 3];
      for (let a = 0; a < 4; a++) { F[d[a]] -= el.qf[a]; for (let b = 0; b < 4; b++) K[d[a]][d[b]] += k[a][b]; }
      els.push(el);
    }
    s.loads.forEach(l => {
      if (l.k === 'P') F[2 * idx(l.a)] -= l.v * f(l.n);
      if (l.k === 'M') F[2 * idx(l.a) + 1] -= l.v * f(l.n);
    });
    const fixed = new Set(), springs = [];
    s.supports.forEach(p => {
      const i = idx(p.x);
      if (p.t === 'encastrement') { fixed.add(2 * i); fixed.add(2 * i + 1); }
      else if (p.t === 'ressort') springs.push({ i, kv: p.kv || 1e4 });
      else fixed.add(2 * i);
    });
    const K0 = K.map(r => r.slice());
    springs.forEach(sp => { K[2 * sp.i][2 * sp.i] += sp.kv; });
    const free = []; for (let d = 0; d < nd; d++) if (!fixed.has(d)) free.push(d);
    const m = free.length;
    const A = free.map(r => free.map(c => K[r][c]));
    const b = free.map(r => F[r]);
    const U = new Array(nd).fill(0);
    let ok = true;
    for (let c = 0; c < m && ok; c++) {
      let p = c; for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-9 * EI) { ok = false; break; }
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      for (let r = c + 1; r < m; r++) { const q = A[r][c] / A[c][c]; for (let k = c; k < m; k++) A[r][k] -= q * A[c][k]; b[r] -= q * b[c]; }
    }
    if (!ok) return { ok: false, EI, xs, cb };
    const sol = new Array(m).fill(0);
    for (let r = m - 1; r >= 0; r--) { let t = b[r]; for (let k = r + 1; k < m; k++) t -= A[r][k] * sol[k]; sol[r] = t / A[r][r]; }
    free.forEach((d, i) => { U[d] = sol[i]; });
    const reac = [];
    fixed.forEach(d => {
      let r = -F[d]; for (let c = 0; c < nd; c++) r += K0[d][c] * U[c];
      reac.push({ node: d >> 1, x: xs[d >> 1], kind: d % 2 ? 'M' : 'V', val: r });
    });
    springs.forEach(sp => reac.push({ node: sp.i, x: xs[sp.i], kind: 'V', val: -sp.kv * U[2 * sp.i], spring: true }));
    // efforts internes
    const pts = [];
    els.forEach(el => {
      const u = [U[2 * el.i], U[2 * el.i + 1], U[2 * el.j], U[2 * el.j + 1]];
      el.q = el.k.map((r, a) => r.reduce((t, v, c) => t + v * u[c], 0) + el.qf[a]);
      const N = Math.max(8, Math.ceil(el.L / s.L * 60));
      for (let t = 0; t <= N; t++) {
        const xi = t / N, x = xs[el.i] + xi * el.L, xl = xi * el.L;
        const V = el.q[0] - el.w * xl;
        const M = -el.q[1] + el.q[0] * xl - el.w * xl * xl / 2;
        const v = (1 - 3 * xi ** 2 + 2 * xi ** 3) * u[0] + (xi - 2 * xi ** 2 + xi ** 3) * el.L * u[1] + (3 * xi ** 2 - 2 * xi ** 3) * u[2] + (xi ** 3 - xi ** 2) * el.L * u[3];
        pts.push({ x, V, M, v, e: el.e });
      }
    });
    // équilibre global (moments en x=0, anti-horaire +)
    let sFy = 0, sM = 0;
    reac.forEach(r => { if (r.kind === 'V') { sFy += r.val; sM += r.val * r.x; } else sM += r.val; });
    s.loads.forEach(l => {
      const k = f(l.n);
      if (l.k === 'P') { sFy -= l.v * k; sM -= l.v * k * l.a; }
      if (l.k === 'q') { const Fq = l.v * k * (l.b - l.a); sFy -= Fq; sM -= Fq * (l.a + l.b) / 2; }
      if (l.k === 'M') sM -= l.v * k;
    });
    return { ok: true, EI, keyX, xs, els, U, reac, pts, sFy, sM, cb, nd, nfree: m };
  }
  root.RDM = { solve, COMBOS };
})(typeof window !== 'undefined' ? window : globalThis);
