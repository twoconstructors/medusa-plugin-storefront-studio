// Once more at the end of its file, with what went wrong before, so that the reporter
// can tell a flaky test from a broken one.
jest.retryTimes(1, { logErrorsBeforeRetry: true })
