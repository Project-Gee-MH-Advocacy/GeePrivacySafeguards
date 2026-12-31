const styles = ['plain', 'next', 'words', 'written']
const outcomes = ['ready', 'unavailable', 'cancelled', 'timed_out', 'interrupted']

// Read own data properties only. Never invoke a supplied getter or copy unknown fields.
function field(object, key) {
  const descriptor = Object.getOwnPropertyDescriptor(object, key)
  return descriptor?.enumerable && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined
}

function record(value, size) {
  if (!value || typeof value !== 'object') return false
  const prototype = Object.getPrototypeOf(value)
  return (prototype === Object.prototype || prototype === null) && Reflect.ownKeys(value).length === size
}

function uniqueList(value, max, allowed) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return null
  const size = Object.getOwnPropertyDescriptor(value, 'length').value
  if (size < 1 || size > max || Reflect.ownKeys(value).length !== size + 1) return null
  const result = new Set()
  for (let i = 0; i < size; i++) {
    const item = field(value, i)
    if (!allowed(item) || result.has(item)) return null
    result.add(item)
  }
  return result
}

function code(value, max) {
  return Number.isInteger(value) && value >= 0 && value <= max && !Object.is(value, -0)
}

function catalogue(policy) {
  try {
    if (!record(policy, 3)) return null
    const intents = uniqueList(field(policy, 'intents'), 9, value => code(value, 8))
    const topics = uniqueList(field(policy, 'topics'), 10000, value => code(value, 9999))
    const formats = uniqueList(field(policy, 'styles'), styles.length, value => styles.includes(value))
    return intents && topics && formats ? { intents, topics, formats } : null
  } catch {
    return null
  }
}

function select(input, allowed) {
  try {
    if (!allowed || !record(input, 4)) return null
    const intent = field(input, 'intent')
    const style = field(input, 'style')
    const tally = field(input, 'tally')
    if (!allowed.intents.has(intent) || Object.is(intent, -0)
        || !allowed.formats.has(style) || typeof tally !== 'boolean') return null
    const ids = uniqueList(field(input, 'topics'), 8, id => !Object.is(id, -0) && allowed.topics.has(id))
    if (!ids) return null
    return Object.freeze({ intent, topics: Object.freeze([...ids]), style, tally })
  } catch {
    return null
  }
}

/** Revalidate at a simulated recipient using its own approved catalogue. */
export function validateSelection(selection, policy) {
  return select(selection, catalogue(policy))
}

/** One pending preview per tab view. Recreate the gate when the catalogue changes. */
export function createReviewGate(policy) {
  const allowed = catalogue(policy)
  let pending = null
  // A proxy trap can revoke or replace a review while its fields are being checked.
  let revision = 0
  return Object.freeze({
    preview(selection) {
      const version = ++revision
      pending = null
      const reviewed = select(selection, allowed)
      if (!reviewed || revision !== version) return null
      const ticket = Symbol()
      pending = { ticket, reviewed }
      return ticket
    },

    confirm(ticket, currentSelection) {
      if (!pending || pending.ticket !== ticket) return null
      const { reviewed } = pending
      const version = revision
      pending = null
      const current = select(currentSelection, allowed)
      if (!current || revision !== version || reviewed.intent !== current.intent || reviewed.style !== current.style
          || reviewed.tally !== current.tally || reviewed.topics.length !== current.topics.length
          || !reviewed.topics.every((id, i) => id === current.topics[i])) return null
      return current
    },

    clear() {
      revision++
      pending = null
    }
  })
}

/** Start once per submission. A late callback cannot replace the first observed ending. */
export function createAttemptCounters() {
  const totals = { started: 0, ready: 0, unavailable: 0, cancelled: 0, timed_out: 0, interrupted: 0, rephrased: 0 }
  return Object.freeze({
    start() {
      totals.started++
      let finished = false
      return Object.freeze({
        finish(outcome) {
          if (finished || !outcomes.includes(outcome)) return false
          finished = true
          totals[outcome]++
          return true
        }
      })
    },

    rephrase(optedIn) {
      if (optedIn !== true) return false
      totals.rephrased++
      return true
    },

    snapshot() {
      return Object.freeze({ ...totals })
    }
  })
}
