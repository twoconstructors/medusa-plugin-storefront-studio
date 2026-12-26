import { isRecord } from "./is-record"

/**
 * Whether two values of JSON are the same. The order of an object's keys does not
 * count, because PostgreSQL does not keep it.
 */
export function isSame(one: unknown, other: unknown): boolean {
  if (Array.isArray(one) && Array.isArray(other)) {
    return (
      one.length === other.length &&
      one.every((item, index) => isSame(item, other[index]))
    )
  }
  if (isRecord(one) && isRecord(other)) {
    const names = Object.keys(one)
    return (
      names.length === Object.keys(other).length &&
      names.every(
        (name) => ownValue(other, name) !== undefined && isSame(one[name], other[name])
      )
    )
  }
  return one === other
}

/** `undefined` also for what every object in JavaScript has, such as `toString`. */
export function ownValue<Value>(
  values: Record<string, Value> | undefined,
  name: string
): Value | undefined {
  return values && Object.prototype.hasOwnProperty.call(values, name)
    ? values[name]
    : undefined
}
