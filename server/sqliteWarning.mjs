import process from 'node:process'

// node:sqlite prints ExperimentalWarning on load under Node 22. From Node 25.7
// it is a release candidate and stays quiet. This file has to run first, before
// that module is evaluated.
const emit = process.emit

process.emit = function (event, ...args) {
  const warning = args[0]
  if (
    event === 'warning' &&
    warning &&
    typeof warning === 'object' &&
    warning.name === 'ExperimentalWarning' &&
    typeof warning.message === 'string' &&
    warning.message.includes('SQLite is an experimental feature')
  ) {
    return false
  }
  return emit.call(this, event, ...args)
}
