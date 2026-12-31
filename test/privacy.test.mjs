import assert from 'node:assert/strict'
import test from 'node:test'
import { createAttemptCounters, createReviewGate, validateSelection } from '../src/privacy.mjs'

const policy = { intents: [7, 8], topics: [18, 19], styles: ['plain', 'next'] }
const selection = (changes = {}) => ({ intent: 7, topics: [18], style: 'next', tally: false, ...changes })

test('the ticket carries no fields and confirmation releases only a fresh immutable copy', () => {
  const gate = createReviewGate(policy)
  const original = selection()
  const ticket = gate.preview(original)
  assert.equal(typeof ticket, 'symbol')
  assert.equal(JSON.stringify({ ticket }), '{}')
  const visible = selection()
  const approved = gate.confirm(ticket, visible)
  assert.deepEqual(approved, original)
  assert.notEqual(approved, visible)
  assert.notEqual(approved.topics, original.topics)
  assert.notEqual(approved.topics, visible.topics)
  assert.ok(Object.isFrozen(approved) && Object.isFrozen(approved.topics))
  assert.deepEqual(Object.keys(approved), ['intent', 'topics', 'style', 'tally'])
  assert.equal(gate.confirm(ticket, visible), null)
  const checked = validateSelection(approved, policy)
  assert.deepEqual(checked, approved)
  assert.notEqual(checked.topics, approved.topics)
})

test('each changed field, including topic order, consumes the matching approval', () => {
  const gate = createReviewGate(policy)
  for (const edit of [
    { intent: 8 }, { topics: [19, 18] }, { topics: [18] }, { style: 'plain' }, { tally: true }, { note: '' }
  ]) {
    const original = selection({ topics: [18, 19] })
    const ticket = gate.preview(original)
    assert.equal(gate.confirm(ticket, { ...original, ...edit }), null)
    assert.equal(gate.confirm(ticket, original), null)
  }
  const original = selection()
  const ticket = gate.preview(original)
  original.topics[0] = 19
  assert.equal(gate.confirm(ticket, original), null)
})

test('edits require a new review and the recipient enforces its own catalogue', () => {
  const gate = createReviewGate(policy)
  const old = gate.preview(selection({ topics: [18, 19] }))
  const kept = selection({ topics: [19], tally: true })
  const current = gate.preview(kept)
  assert.equal(gate.confirm(old, kept), null)
  const checked = gate.confirm(current, kept)
  assert.deepEqual(checked, kept)
  assert.equal(validateSelection(checked, { ...policy, topics: [18] }), null)
})

test('false, foreign, declined, superseded and invalidated tickets cannot send', () => {
  const a = createReviewGate(policy)
  const b = createReviewGate(policy)
  const ticket = a.preview(selection())
  assert.equal(b.confirm(ticket, selection()), null)
  for (const fake of [false, null, Symbol(), {}, undefined]) {
    assert.equal(a.confirm(fake, selection()), null)
  }
  a.clear()
  assert.equal(a.confirm(ticket, selection()), null)
  const replaced = a.preview(selection())
  assert.equal(a.preview(null), null)
  assert.equal(a.confirm(replaced, selection()), null)
})

test('both boundaries reject malformed input, inherited data and unexpected properties', () => {
  const gate = createReviewGate(policy)
  const hidden = Object.defineProperty(selection(), 'draft', { value: 'paper kite' })
  const decorated = Object.assign([18], { note: 'paper kite' })
  let reads = 0
  const accessor = Object.defineProperty(selection(), 'intent', { get() { reads++; return 7 } })
  const proxy = Proxy.revocable(selection(), {})
  proxy.revoke()
  for (const bad of [
    null, false, {}, [], Object.create(selection()), hidden, accessor, proxy.proxy,
    selection({ [Symbol()]: true }), selection({ transcript: 'paper kite' }),
    selection({ style: 'PLAIN' }), selection({ style: 'words' }), selection({ tally: 'false' }),
    selection({ intent: 1 }), selection({ intent: '7' }), selection({ intent: 7.1 }),
    ...[[], [18, 18], [20], ['18'], [NaN], [null], Array(1), decorated].map(topics => selection({ topics }))
  ]) {
    assert.equal(gate.preview(bad), null)
    assert.equal(validateSelection(bad, policy), null)
  }
  assert.equal(reads, 0)
})

test('a clear during validation prevents approval', () => {
  const gate = createReviewGate(policy)
  const clearing = new Proxy(selection(), {
    ownKeys(input) {
      gate.clear()
      return Reflect.ownKeys(input)
    }
  })
  assert.equal(gate.preview(clearing), null)
  const ticket = gate.preview(selection())
  assert.equal(gate.confirm(ticket, clearing), null)
})

test('the gate snapshots its policy, limits topics and fails closed on malformed catalogues', () => {
  const topics = Array.from({ length: 9 }, (_, i) => i)
  const mutable = { ...policy, topics: [...topics] }
  const gate = createReviewGate(mutable)
  mutable.topics.push(18)
  assert.equal(gate.preview(selection()), null)
  assert.equal(gate.preview(selection({ topics })), null)
  const eight = selection({ topics: topics.slice(0, 8) })
  assert.deepEqual(gate.confirm(gate.preview(eight), eight), eight)
  for (const bad of [undefined, {}, { ...policy, intents: [9] }, { ...policy, topics: [18, 18] },
    { ...policy, topics: [-1, 18] }, { ...policy, styles: ['next', 'other'] }]) {
    assert.equal(createReviewGate(bad).preview(selection()), null)
    assert.equal(validateSelection(selection(), bad), null)
  }
})

test('count starts first, keep a missing result unknown and reject duplicate or late endings', () => {
  const counts = createAttemptCounters()
  counts.start()
  const early = counts.snapshot()
  for (const ending of ['ready', 'unavailable', 'cancelled', 'timed_out', 'interrupted']) {
    const attempt = counts.start()
    assert.equal(attempt.finish('not_an_outcome'), false)
    assert.equal(attempt.finish(ending), true)
    assert.equal(attempt.finish('ready'), false)
  }
  assert.equal(counts.rephrase(false), false)
  assert.equal(counts.rephrase('true'), false)
  assert.equal(counts.rephrase(true), true)
  assert.ok(Object.isFrozen(early))
  assert.equal(early.started, 1)
  assert.deepEqual(counts.snapshot(), {
    started: 6, ready: 1, unavailable: 1, cancelled: 1, timed_out: 1, interrupted: 1, rephrased: 1
  })
})

test('decline causes no lookup and a late reply cannot restore a cleared exchange', async () => {
  const gate = createReviewGate(policy)
  const counters = createAttemptCounters()
  let lookups = 0
  const recipient = input => {
    if (!validateSelection(input, policy)) return null
    lookups++
    return Promise.resolve('Synthetic result')
  }
  const ticket = gate.preview(selection())
  gate.clear()
  assert.equal(gate.confirm(ticket, selection()), null)
  assert.equal(recipient(selection({ draft: 'paper kite' })), null)
  assert.equal(lookups, 0)

  for (const outcome of ['cancelled', 'interrupted']) {
    const approved = gate.confirm(gate.preview(selection()), selection())
    const send = counters.start()
    let displayed = false
    const pending = recipient(approved).then(() => {
      if (send.finish('ready')) displayed = true
    })
    gate.clear()
    assert.ok(send.finish(outcome))
    await pending
    assert.equal(displayed, false)
  }
  assert.equal(lookups, 2)
  assert.deepEqual(counters.snapshot(), {
    started: 2, ready: 0, unavailable: 0, cancelled: 1, timed_out: 0, interrupted: 1, rephrased: 0
  })
})
