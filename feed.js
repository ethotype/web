// What people see: the newest proofs, with the name of whoever published each one first.

const PAGE = 40, EACH = 3
const cut = text => text.length > 240 ? text.slice(0, 239) + '…' : text
export const owner = name => name.split('.').slice(-2).join('.')

/**
 * publishers: name -> { rules, proofs, indexer }, seen: what is known about each proof, rule and contract.
 * There is one row for each rule and contract. A copy or a second version does not get to the top again.
 */
export function table({ publishers, seen, accepted, refused }) {
  const holds = new Map([...publishers].map(([name, p]) => [name, new Set(p.proofs.map(x => x.cid))]))
  const rows = new Map(), rules = new Map(), writers = new Map()
  for (const [name, p] of publishers) {
    if (p.indexer) continue
    writers.set(name, { name, rules: 0, proofs: 0, seen: 0 })
    for (const r of p.rules) {
      const by = seen.rules[r.cid]?.by
      if (!rules.has(r.cid) || by === name) rules.set(r.cid, { label: r.label, summary: cut(r.summary), by: name, seen: seen.rules[r.cid]?.seen || 0, proofs: 0 })
    }
    for (const x of p.proofs) {
      const known = seen.proofs[x.cid]
      if (!known || refused.has(x.cid)) continue
      const row = { cid: x.cid, rule: x.rule, contract: x.contract, claim: known.claim, size: known.size, seen: known.seen,
        by: holds.get(known.by)?.has(x.cid) ? known.by : name, checked: accepted.has(x.cid) }
      const key = x.rule + x.contract, old = rows.get(key)
      if (!old || (row.checked - old.checked || old.seen - row.seen) > 0) rows.set(key, row)
    }
  }
  const proofs = [...rows.values()].sort((a, b) => b.seen - a.seen || (a.cid < b.cid ? -1 : 1))
  for (const x of proofs) {
    const w = writers.get(x.by), r = rules.get(x.rule)
    if (w) { w.proofs++; w.seen = Math.max(w.seen, x.seen) }
    if (r) r.proofs++
  }
  for (const r of rules.values()) { const w = writers.get(r.by); if (w) { w.rules++; w.seen = Math.max(w.seen, r.seen) } }
  return { proofs, rules, writers: [...writers.values()].filter(w => w.rules || w.proofs).sort((a, b) => b.seen - a.seen || (a.name < b.name ? -1 : 1)) }
}

/** ask: q (words), rule, contract, by, skip */
export function page({ proofs, rules, writers }, contracts, ask) {
  const words = (ask.q || '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8)
  const has = (...texts) => { const all = texts.join(' ').toLowerCase(); return words.every(w => all.includes(w)) }
  const about = cid => { const r = rules.get(cid); return r ? [r.label, r.summary, r.by] : [] }
  let found = proofs.filter(x => (!ask.rule || x.rule === ask.rule) && (!ask.contract || x.contract === ask.contract) && (!ask.by || x.by === ask.by)
    && (!words.length || has(x.by, x.contract, x.cid, contracts[x.contract]?.name || '', contracts[x.contract]?.address || '', ...about(x.rule))))
  // One owner cannot fill a page. The last row that is shown says that there are more.
  if (!ask.by) {
    const count = new Map()
    found = found.filter(x => { const n = (count.get(owner(x.by)) || 0) + 1; count.set(owner(x.by), n); return n <= EACH })
    const last = new Map(found.map((x, i) => [owner(x.by), i]))
    found = found.map((x, i) => count.get(owner(x.by)) > EACH && last.get(owner(x.by)) === i ? { ...x, more: true } : x)
  }
  const skip = Math.max(0, Math.floor(+ask.skip) || 0), part = found.slice(skip, skip + PAGE)
  const front = !ask.rule && !ask.contract
  const open = front ? [...rules].filter(([, r]) => !r.proofs && (!ask.by || r.by === ask.by) && has(r.label, r.summary, r.by)).sort((a, b) => b[1].seen - a[1].seen).slice(0, PAGE) : []
  const named = new Set([...part.map(x => x.rule), ...open.map(([cid]) => cid), ...ask.rule ? [ask.rule] : []])
  return {
    total: found.length, next: skip + PAGE < found.length ? skip + PAGE : null, proofs: part, open: open.map(([cid]) => cid),
    rules: Object.fromEntries([...named].filter(c => rules.has(c)).map(c => [c, rules.get(c)])),
    contracts: Object.fromEntries([...new Set([...part.map(x => x.contract), ...ask.contract ? [ask.contract] : []])].filter(h => contracts[h]).map(h => [h, contracts[h]])),
    writers: front ? writers.filter(w => (!ask.by || w.name === ask.by) && has(w.name)).slice(0, PAGE) : []
  }
}
