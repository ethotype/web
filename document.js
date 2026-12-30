// The document of a publisher: one DAG-CBOR block with all lists. github.com/ethotype/protocol defines it. Reads it strictly and writes it.

export const LIMIT = 1 << 20, ROWS = 8192, PAGES = 16, SAME = 4
const RAW = 0x55, DAG = 0x71

// CIDs: version 1, base32, SHA-256
const A32 = 'abcdefghijklmnopqrstuvwxyz234567'
export const isCid = s => /^baf(krei|yrei)[a-z2-7]{52}$/.test(s)
export function base32(data) {
  let out = '', bits = 0, value = 0
  for (const x of data) {
    value = value << 8 | x; bits += 8
    while (bits >= 5) { bits -= 5; out += A32[value >> bits & 31]; value &= (1 << bits) - 1 }
  }
  return 'b' + (bits ? out + A32[value << 5 - bits & 31] : out)
}
export function unbase32(text) {
  const out = []
  let bits = 0, value = 0
  for (const c of text) {
    value = value << 5 | A32.indexOf(c); bits += 5
    if (bits >= 8) { bits -= 8; out.push(value >> bits); value &= (1 << bits) - 1 }
  }
  return Uint8Array.from(out)
}

export class Link { constructor(cid) { this.cid = cid } }

export function compare(a, b) {
  for (let i = 0; i < a.length && i < b.length; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return a.length - b.length
}
const bytes = s => new TextEncoder().encode(s), utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const id = link => unbase32(link.cid.slice(1))
const no = what => { throw Error(`This document is not in order: ${what}`) }

// ---- DAG-CBOR in its only form ----

/** A value that no known key has, such as a fraction, becomes null. */
export function decode(data) {
  let at = 0
  const take = n => { if (at + n > data.length) no('it ends too early'); return data.subarray(at, at += n) }
  const read = deep => {
    if (deep > 16) no('it is too deep')
    const [first] = take(1), type = first >> 5, low = first & 31
    if (type === 7) {
      if (first === 0xfb) { if (!Number.isFinite(new DataView(take(8).slice().buffer).getFloat64(0))) no('a number') } else if (first < 0xf4 || first > 0xf6) no('a value')
      return null
    }
    if (low > 27) no('a length')
    const n = low < 24 ? low : take(1 << low - 24).reduce((a, b) => a * 256 + b, 0)
    if (low > 23 && n < [24, 256, 65536, 2 ** 32][low - 24]) no('a length')
    if (type < 2) return type || !Number.isSafeInteger(n) ? null : n
    if (type === 2) return take(n)
    if (type === 3) { try { return utf8.decode(take(n)) } catch { no('a text') } }
    if (type === 4) { const list = []; for (let i = 0; i < n; i++) list.push(read(deep + 1)); return list }
    if (type === 5) {
      const map = Object.create(null)
      let last
      for (let i = 0; i < n; i++) {
        const key = read(deep + 1)
        if (typeof key !== 'string') no('a key')
        const now = bytes(key)
        if (last && (last.length - now.length || compare(last, now)) >= 0) no('the order of keys')
        last = now; map[key] = read(deep + 1)
      }
      return map
    }
    // The bytes of a link are a part of it and no level of their own
    const inside = n === 42 && data[at] >> 5 === 2 ? read(deep) : null
    if (!inside || inside[0] !== 0 || !anyCid(inside.subarray(1))) no('a link')
    return new Link(base32(inside.subarray(1)))
  }
  const value = read(0)
  if (at !== data.length) no('something follows it')
  return value
}

/** A key that nobody knows yet can link anything: any codec and any hash, or the old CIDs that begin with Qm. */
function anyCid(data) {
  let at = 0
  const number = () => {
    for (let n = 0, i = 0; i < 9; i++) {
      const x = data[at++]
      if (x === undefined) return
      n += (x & 127) * 2 ** (7 * i)
      if (x < 128) return x || !i ? n : undefined
    }
  }
  if (number() === 1) return number() !== undefined && number() !== undefined && number() === data.length - at
  return data.length === 34 && data[0] === 0x12 && data[1] === 0x20
}

export function encode(value) {
  const parts = []
  const head = (type, n) => parts.push(Uint8Array.from(n < 24 ? [type << 5 | n] : n < 256 ? [type << 5 | 24, n] : n < 65536 ? [type << 5 | 25, n >> 8, n & 255] : [type << 5 | 26, n >>> 24, n >> 16 & 255, n >> 8 & 255, n & 255]))
  const write = v => {
    if (v instanceof Link) { parts.push(Uint8Array.of(0xd8, 42, 0x58, 37, 0), id(v)) }
    else if (typeof v === 'number') head(0, v)
    else if (typeof v === 'string') { const b = bytes(v); head(3, b.length); parts.push(b) }
    else if (v instanceof Uint8Array) { head(2, v.length); parts.push(v) }
    else if (Array.isArray(v)) { head(4, v.length); v.forEach(write) }
    else {
      const keys = Object.keys(v).filter(k => v[k] !== undefined).map(k => [bytes(k), v[k]]).sort(([a], [b]) => a.length - b.length || compare(a, b))
      head(5, keys.length)
      for (const [k, x] of keys) { head(3, k.length); parts.push(k); write(x) }
    }
  }
  write(value)
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}

// ---- The form of each list ----

const link = codec => v => v instanceof Link && compare(id(v).subarray(0, 4), [1, codec, 0x12, 0x20]) === 0
// Control characters, spaces that are not the usual one, and what nobody sees. Written out, because a category of
// Unicode has other characters in another version, and then two readers would not agree on a document.
const HIDDEN = /[\0-\x1f\x7f-\xa0\xad\u0600-\u0605\u061c\u06dd\u070f\u0890\u0891\u08e2\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u2064\u2066-\u206f\u3000\ue000-\uf8ff\ufeff\ufff9-\ufffb\u{110bd}\u{110cd}\u{13430}-\u{1343f}\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0001}\u{e0020}-\u{e007f}\u{f0000}-\u{ffffd}\u{100000}-\u{10fffd}]/u
const line = most => v => typeof v === 'string' && v !== '' && [...v].length <= most && !HIDDEN.test(v)
const name = v => typeof v === 'string' && v.length < 64 && /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(v) && !exact(v)
const exact = v => isCid(v) && base32(unbase32(v.slice(1))) === v
export const isId = v => typeof v === 'string' && v.startsWith('bafyrei') && exact(v)
const isProgram = v => typeof v === 'string' && /^[a-z]{1,16}:[0-9a-z.-]{1,64}$/.test(v)
const like = expression => v => typeof v === 'string' && expression.test(v)

// field: [test, whether it has to be there]
const FIELDS = {
  rules: { name: [name, 1], rule: [link(DAG), 1], model: [link(DAG), 1], summary: [line(160)], fail: [line(160)], details: [line(1200)], names: [link(RAW)] },
  replaced: { old: [v => isId(v) || isProgram(v), 1], by: [link(DAG)], kind: [v => name(v) && v.length < 33, 1], reason: [line(160), 1] },
  places: { chain: [like(/^[-a-z0-9]{3,8}:[-_a-zA-Z0-9]{1,32}$/), 1], from: [v => Number.isInteger(v) && v < 253402300800, 1], fork: [like(/^[0-9a-z.-]{1,32}$/)], model: [link(DAG)], reason: [line(160)] },
  proofs: { rule: [link(DAG), 1], contract: [v => v instanceof Uint8Array && v.length === 32, 1], proof: [link(RAW), 1], library: [link(DAG)], code: [link(RAW)] },
  // What a publisher calls a model and says about it. One row for a model
  models: { model: [link(DAG), 1], name: [name, 1], summary: [line(160)], gaps: [line(160)], details: [line(1200)] }
}
/** What every reader calls a model without parts. No document gives that name to a model. */
export const BARE = 'code-alone'
const byText = key => (a, b) => compare(bytes(a[key]), bytes(b[key]))
const model = row => row.model ? id(row.model) : new Uint8Array()
export const ORDER = {
  rules: byText('name'), replaced: byText('old'),
  places: (a, b) => byText('chain')(a, b) || a.from - b.from || compare(model(a), model(b)),
  proofs: (a, b) => compare(id(a.rule), id(b.rule)) || compare(a.contract, b.contract) || compare(id(a.proof), id(b.proof)),
  models: (a, b) => compare(id(a.model), id(b.model))
}

const isRow = r => r !== null && typeof r === 'object' && Object.getPrototypeOf(r) === null
function lists(doc, which) {
  for (const key of which.filter(k => k in doc)) {
    const list = doc[key]
    if (!Array.isArray(list) || !list.length || list.length > ROWS) no(key)
    list.forEach((row, i) => {
      if (!isRow(row)) no(key)
      for (const [field, [good, must]] of Object.entries(FIELDS[key])) if (field in row ? !good(row[field]) : must) no(`${key}, ${field}`)
      const last = list[i - 1]
      if (last && ORDER[key](last, row) >= 0) no(`the order of ${key}`)
      if (key === 'proofs') {
        const early = list[i - SAME]
        if (early && early.rule.cid === row.rule.cid && !compare(early.contract, row.contract)) no('too many proofs for one question')
        if (row.code && compare(id(row.code).subarray(4), row.contract)) no('the code of a contract')
      }
      if (key === 'replaced' && row.by && !isId(row.old)) no('a program has no successor here')
      if (key === 'models' && row.name === BARE) no('the name that readers have for the model without parts')
      if (key === 'places') {
        if (last && last.chain === row.chain && last.from === row.from && last.fork !== row.fork) no('two forks at one time')
        if (row.chain.startsWith('eip155:') && (!/^eip155:[1-9][0-9]*$/.test(row.chain) || row.fork && !/^0x[0-9a-f]{8}$/.test(row.fork))) no('a chain or a fork')
      }
    })
  }
}
const some = (doc, key, most, good) => {
  if (!(key in doc)) return
  const list = doc[key]
  if (!Array.isArray(list) || !list.length || list.length > most || !list.every(good)) no(key)
}
const once = list => new Set(list).size === list.length

function start(data, format) {
  if (data.length > LIMIT) no('it is too large')
  const doc = decode(data)
  if (!isRow(doc) || doc.format !== format) no('its format')
  return doc
}
export function open(data) {
  const doc = start(data, 'ethotype-document-v1')
  lists(doc, Object.keys(FIELDS))
  some(doc, 'older', PAGES, link(DAG))
  if (doc.older && !once(doc.older.map(l => l.cid))) no('older')
  some(doc, 'indexers', 8, v => typeof v === 'string' && v.length < 256 && /^https:\/\/[a-z0-9.-]+(:[1-9]\d{0,4})?$/.test(v) && +(v.split(':')[2] || 1) < 65536)
  if (doc.indexers && !once(doc.indexers)) no('indexers')
  some(doc, 'blocks', ROWS, v => v instanceof Uint8Array && v.length > 0)
  return doc
}
export function openPage(data) {
  const doc = start(data, 'ethotype-page-v1')
  if (!doc.proofs) no('proofs')
  lists(doc, ['proofs'])
  return doc
}

/** The proofs of a document in the form that the rest of the program uses, and back. */
const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
export const listed = doc => (doc.proofs || []).map(r => ({ rule: r.rule.cid, contract: hex(r.contract), cid: r.proof.cid, library: r.library?.cid || '' }))
const row = x => ({ rule: new Link(x.rule), contract: Uint8Array.from(x.contract.match(/../g), b => parseInt(b, 16)), proof: new Link(x.cid), library: x.library ? new Link(x.library) : undefined, code: x.code ? new Link(x.code) : undefined })

/** Whether a proof can stand in a list at all. */
export const fits = x => [x.rule, x.cid, x.library, x.code].every(c => !c || exact(c)) && /^[0-9a-f]{64}$/.test(x.contract)
  && Object.entries(row(x)).every(([field, v]) => v === undefined ? !FIELDS.proofs[field][1] : FIELDS.proofs[field][0](v))
/** Rows in the order that the format wants. */
export const rows = list => list.map(x => [hex(unbase32(x.rule.slice(1))) + x.contract + hex(unbase32(x.cid.slice(1))), x]).sort(([a], [b]) => a < b ? -1 : 1).map(([, x]) => row(x))
