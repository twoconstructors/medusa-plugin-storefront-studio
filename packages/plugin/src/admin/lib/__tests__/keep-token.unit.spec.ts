/// <reference types="jest" />
import { FetchError } from "@medusajs/js-sdk"
import {
  keepToken,
  RENEW_AFTER,
  RETRY_AFTER,
  RETRY_REFUSED_AFTER,
} from "../keep-token"

const MINUTE = 60_000

describe("keepToken", () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  /** `answers` are what the server gives, one after the other. */
  function start(...answers: (string | Error | Promise<string>)[]) {
    const ask = jest.fn(async () => {
      const answer = answers.shift()
      if (answer === undefined || answer instanceof Error) {
        throw answer ?? new Error("no more answers")
      }
      return await answer
    })
    const onToken = jest.fn()
    const onFailure = jest.fn()
    const stop = keepToken({ ask, onToken, onFailure })
    return { ask, onToken, onFailure, stop }
  }

  it("asks at once, and again long before the token expires", async () => {
    const { ask, onToken } = start("one", "two", "three")
    await jest.advanceTimersByTimeAsync(0)
    expect(onToken.mock.calls).toEqual([["one"]])

    await jest.advanceTimersByTimeAsync(RENEW_AFTER - MINUTE)
    expect(ask).toHaveBeenCalledTimes(1)
    await jest.advanceTimersByTimeAsync(2 * MINUTE)
    expect(onToken.mock.calls).toEqual([["one"], ["two"]])
    expect(RENEW_AFTER).toBeLessThan(15 * MINUTE)

    await jest.advanceTimersByTimeAsync(RENEW_AFTER)
    expect(onToken).toHaveBeenLastCalledWith("three")
  })

  it("goes on trying after a failure, however long it takes", async () => {
    const lost = Array.from({ length: 300 }, () => new Error("lost"))
    const { onToken, onFailure } = start("one", ...lost, "two")

    await jest.advanceTimersByTimeAsync(RENEW_AFTER + 300 * RETRY_AFTER - MINUTE)
    expect(onFailure.mock.calls.length).toBeGreaterThan(200)
    expect(onToken).toHaveBeenCalledTimes(1)

    await jest.advanceTimersByTimeAsync(5 * MINUTE)
    expect(onToken.mock.calls).toEqual([["one"], ["two"]])
  })

  it("waits longer when the server said no", async () => {
    const { ask, onToken } = start(
      new FetchError("Unauthorized", "Unauthorized", 401),
      new FetchError("Broken", "Internal Server Error", 500),
      "one"
    )
    await jest.advanceTimersByTimeAsync(RETRY_REFUSED_AFTER - 1_000)
    expect(ask).toHaveBeenCalledTimes(1)

    // A server that broke is no refusal.
    await jest.advanceTimersByTimeAsync(1_000 + RETRY_AFTER)
    expect(onToken.mock.calls).toEqual([["one"]])
  })

  it("asks as soon as a laptop wakes up", async () => {
    const { onToken } = start("one", "two")
    await jest.advanceTimersByTimeAsync(0)

    // The clock went on, and the timers did not.
    jest.setSystemTime(Date.now() + 60 * MINUTE)
    await jest.advanceTimersByTimeAsync(1_000)

    expect(onToken).toHaveBeenLastCalledWith("two")
  })

  it("asks when the clock was set back, which hides a token's age", async () => {
    const { onToken } = start("one", "two")
    await jest.advanceTimersByTimeAsync(0)

    jest.setSystemTime(Date.now() - 60 * MINUTE)
    await jest.advanceTimersByTimeAsync(1_000)

    expect(onToken).toHaveBeenLastCalledWith("two")
  })

  it("waits for a slow answer, and does not ask twice", async () => {
    let answer = (_token: string) => {}
    const slow = new Promise<string>((resolve) => (answer = resolve))
    const { ask, onToken } = start(slow, "two")

    await jest.advanceTimersByTimeAsync(RENEW_AFTER * 2)
    expect(ask).toHaveBeenCalledTimes(1)
    answer("one")
    await jest.advanceTimersByTimeAsync(1_000)

    // It counts from when it was asked for, so this one is old already.
    expect(onToken.mock.calls).toEqual([["one"], ["two"]])
  })

  it("tells nothing once it was ended", async () => {
    let answer = (_token: string) => {}
    const slow = new Promise<string>((resolve) => (answer = resolve))
    const { ask, onToken, stop } = start(slow)

    stop()
    answer("one")
    await jest.advanceTimersByTimeAsync(RENEW_AFTER * 2)

    expect(ask).toHaveBeenCalledTimes(1)
    expect(onToken).not.toHaveBeenCalled()
  })
})
