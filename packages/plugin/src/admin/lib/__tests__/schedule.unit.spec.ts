/// <reference types="jest" />
import {
  markOf,
  nextChangeOf,
  nextDueOf,
  problemWithEnd,
  problemWithTimes,
  type Refusal,
  type Schedule,
} from "../schedule"

const refusal: Refusal = {
  refused_at: "2027-01-18T07:00:00.000Z",
  message: "No",
  errors: [],
}
const scheduled: Schedule = {
  revision: 1,
  starts_at: "2027-01-18T07:00:00.000Z",
  ends_at: null,
  scheduled_at: "2027-01-02T07:00:00.000Z",
  scheduled_by: null,
  refusal: null,
}
const plain = {
  status: "published" as const,
  ends_at: null,
  end_refusal: null,
  scheduled: null,
}
const ends_at = "2027-01-10T07:00:00.000Z"

it("marks what waits, and what was refused before that", () => {
  expect(markOf(plain)).toBe("published")
  // It is live, and nothing new is to come.
  expect(markOf({ ...plain, end_refusal: null })).toBe("published")
  expect(markOf({ ...plain, scheduled })).toBe("scheduled")
  expect(markOf({ ...plain, scheduled: { ...scheduled, refusal } })).toBe(
    "schedule_failed"
  )
  expect(markOf({ ...plain, scheduled, end_refusal: refusal })).toBe(
    "schedule_failed"
  )
})

it("tells what happens next", () => {
  const start = new Date(scheduled.starts_at)
  const end = new Date(ends_at)
  expect(nextChangeOf(plain)).toBeUndefined()
  expect(nextChangeOf({ ...plain, status: "draft", scheduled })).toMatchObject({
    kind: "start",
    at: start,
  })
  expect(nextChangeOf({ ...plain, ends_at, scheduled })).toMatchObject({
    kind: "change",
    at: start,
  })
  expect(nextChangeOf({ ...plain, ends_at })).toMatchObject({
    kind: "end",
    at: end,
  })
  // Someone has to solve it.
  expect(
    nextChangeOf({ ...plain, ends_at, scheduled, end_refusal: refusal })
  ).toMatchObject({ kind: "end", refusal })
})

it("knows when to look again", () => {
  const start = Date.parse(scheduled.starts_at)
  expect(nextDueOf(plain)).toBeUndefined()
  expect(nextDueOf({ ...plain, scheduled })).toBe(start)
  expect(nextDueOf({ ...plain, scheduled, ends_at })).toBe(Date.parse(ends_at))
  // What was refused is not tried again.
  expect(
    nextDueOf({ ...plain, scheduled, ends_at, end_refusal: refusal })
  ).toBe(start)
})

it("knows which times cannot be used", () => {
  const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000)
  expect(problemWithTimes(null, null)).toBe("noStart")
  expect(problemWithTimes(inHours(-1), null)).toBe("startPassed")
  expect(problemWithTimes(inHours(2), inHours(1))).toBe("endFirst")
  expect(problemWithTimes(inHours(1), inHours(2))).toBeUndefined()
  expect(problemWithTimes(inHours(1), null)).toBeUndefined()
  expect(problemWithEnd(inHours(-1))).toBe("endPassed")
  expect(problemWithEnd(null)).toBeUndefined()
})
