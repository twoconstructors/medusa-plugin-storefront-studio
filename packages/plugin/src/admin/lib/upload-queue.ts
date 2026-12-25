import { FetchError } from "@medusajs/js-sdk"
import { IMAGE_TOO_LARGE, MAX_IMAGE_SIZE } from "../../images/formats"
import { isRefusal } from "./use-error-text"

/** How many files are sent at a time. The others wait. */
export const SENT_AT_ONCE = 3

/** A file that someone chose or dropped. A folder can only be dropped. */
export type ChosenFile = { file: File; isFolder?: boolean }

/** Why an image is not in the library, or may not be. */
export type UploadFailure =
  | { reason: "refused"; error: { code?: string; message: string } }
  /**
   * The connection was lost, or the server broke. It `mayBeStored` when all of
   * the file could have reached the server.
   */
  | { reason: "no_answer"; mayBeStored: boolean }
  | { reason: "signed_out" }
  /** Something before Medusa, such as a proxy, takes no file of this size. */
  | { reason: "server_limit" }
  | { reason: "folder" }
  /** It was stored already, and could not be deleted again. */
  | { reason: "not_cancelled" }

/** What stands before Medusa answers so when it lost Medusa's own answer. */
const GATEWAY_ERRORS = [502, 503, 504]

/** `isCutOff` when the server cannot have the whole file. */
export function toUploadFailure(
  error: unknown,
  isCutOff: boolean
): UploadFailure {
  if (!isRefusal(error)) {
    // An upload that broke in Medusa itself is undone.
    const isUndone =
      error instanceof FetchError &&
      !GATEWAY_ERRORS.includes(error.status ?? 0)
    return { reason: "no_answer", mayBeStored: !isUndone && !isCutOff }
  }
  if (error.status === 401) {
    return { reason: "signed_out" }
  }
  return error.status === 413
    ? { reason: "server_limit" }
    : { reason: "refused", error }
}

/**
 * Sends one file, and says how much of it is sent, from 0 to 1. It never throws,
 * also not when the signal stops it.
 */
export type SendFile<Image> = (
  file: File,
  options: { signal: AbortSignal; onProgress: (sent: number) => void }
) => Promise<{ image: Image } | { failure: UploadFailure }>

type Progress<Image> =
  | { status: "waiting" }
  | { status: "sending"; sent: number }
  /** All of it is sent, and the server checks and stores it. */
  | { status: "storing" }
  /** Cancelled while it was being stored, so that it has to be deleted. */
  | { status: "cancelling" }
  | { status: "done"; image: Image }
  | { status: "failed"; failure: UploadFailure }

export type Upload<Image> = { id: string; file: File } & Progress<Image>

export type UploadState<Image> = {
  /** In the order in which they were added. */
  uploads: readonly Upload<Image>[]
  /** How often the library changed, or may have. */
  changes: number
}

/** Whether it is not over yet. */
export const isRunning = ({ status }: Upload<unknown>): boolean =>
  status !== "done" && status !== "failed"

/** What the server says about the file itself, whoever sends it and whenever. */
const REFUSED_FILES = ["unsupported_image", "unsafe_svg", IMAGE_TOO_LARGE.code]

/** Whether the same file could be stored the next time. */
export function canSendAgain(failure: UploadFailure): boolean {
  switch (failure.reason) {
    case "refused":
      return !REFUSED_FILES.includes(failure.error.code ?? "")
    case "folder":
    case "not_cancelled":
      return false
    default:
      return true
  }
}

/**
 * Sends files to the media library, each alone and a few at a time. It never
 * sends one again by itself, because the first could be stored already.
 */
export class UploadQueue<Image> {
  private readonly send: SendFile<Image>
  private readonly remove: (image: Image) => Promise<unknown>
  private state: UploadState<Image> = { uploads: [], changes: 0 }
  private readonly listeners = new Set<() => void>()
  /** Of the requests that run. */
  private readonly stops = new Map<string, AbortController>()
  private lastId = 0

  constructor(options: {
    send: SendFile<Image>
    /** Deletes an image that was stored before it was cancelled. */
    remove: (image: Image) => Promise<unknown>
  }) {
    this.send = options.send
    this.remove = options.remove
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  readonly getState = (): UploadState<Image> => this.state

  isBusy(): boolean {
    return this.state.uploads.some(isRunning)
  }

  add(chosen: ChosenFile[]): void {
    const added = chosen.map(
      ({ file, isFolder }): Upload<Image> => ({
        id: String(++this.lastId),
        file,
        ...firstProgress(file, isFolder),
      })
    )
    this.update([...this.state.uploads, ...added])
    this.sendNext()
  }

  /**
   * Leaves no image behind. A file that is not sent completely is not stored.
   * One that is could be, whatever happens to the request, so its answer is
   * waited for and the image deleted.
   */
  cancel(id: string): void {
    const upload = this.find(id)
    if (upload?.status === "storing") {
      this.set(id, { status: "cancelling" })
    } else if (upload?.status === "waiting" || upload?.status === "sending") {
      this.drop(id)
      this.stops.get(id)?.abort()
    }
  }

  /** Takes one that failed out of the list. */
  dismiss(id: string): void {
    if (this.find(id)?.status === "failed") {
      this.drop(id)
    }
  }

  sendAgain(id: string): void {
    const upload = this.find(id)
    if (upload?.status === "failed" && canSendAgain(upload.failure)) {
      this.set(id, { status: "waiting" })
      this.sendNext()
    }
  }

  /** Takes those out of the list that are in the library. */
  clearDone(): void {
    const left = this.state.uploads.filter(({ status }) => status !== "done")
    if (left.length < this.state.uploads.length) {
      this.update(left)
    }
  }

  private sendNext(): void {
    for (const { id, file, status } of this.state.uploads) {
      if (this.stops.size >= SENT_AT_ONCE) {
        return
      }
      if (status === "waiting") {
        void this.run(id, file)
      }
    }
  }

  private async run(id: string, file: File): Promise<void> {
    const stop = new AbortController()
    this.stops.set(id, stop)
    this.set(id, { status: "sending", sent: 0 })
    const answer = await this.send(file, {
      signal: stop.signal,
      onProgress: (sent) => {
        if (this.find(id)?.status === "sending") {
          this.set(
            id,
            sent < 1 ? { status: "sending", sent } : { status: "storing" }
          )
        }
      },
    })
    await this.finish(id, answer)
    this.stops.delete(id)
    this.sendNext()
  }

  private async finish(
    id: string,
    answer: Awaited<ReturnType<SendFile<Image>>>
  ): Promise<void> {
    const status = this.find(id)?.status
    // It is not in the list any more when its request was stopped.
    const isCancelled = status === undefined || status === "cancelling"

    if ("failure" in answer) {
      const { failure } = answer
      const mayBeStored = failure.reason === "no_answer" && failure.mayBeStored
      if (isCancelled && !mayBeStored) {
        this.drop(id)
      } else {
        this.set(id, { status: "failed", failure })
      }
      // The last bytes can arrive just before the request is stopped, which
      // nobody hears of. The list then shows the image.
      if (mayBeStored || status === undefined) {
        this.countChange()
      }
      return
    }

    if (!isCancelled) {
      this.set(id, { status: "done", image: answer.image })
    } else {
      const isRemoved = await this.remove(answer.image).then(
        () => true,
        () => false
      )
      if (isRemoved) {
        this.drop(id)
      } else {
        this.set(id, { status: "failed", failure: { reason: "not_cancelled" } })
      }
    }
    this.countChange()
  }

  private find(id: string): Upload<Image> | undefined {
    return this.state.uploads.find((upload) => upload.id === id)
  }

  /** Does nothing for one that is not in the list any more. */
  private set(id: string, progress: Progress<Image>): void {
    this.update(
      this.state.uploads.map((upload) =>
        upload.id === id ? { id, file: upload.file, ...progress } : upload
      )
    )
  }

  private drop(id: string): void {
    this.update(this.state.uploads.filter((upload) => upload.id !== id))
  }

  private countChange(): void {
    this.update(this.state.uploads, this.state.changes + 1)
  }

  private update(
    uploads: readonly Upload<Image>[],
    changes = this.state.changes
  ): void {
    this.state = { uploads, changes }
    this.listeners.forEach((listener) => listener())
  }
}

/** Without waiting for the server, where the browser knows it already. */
function firstProgress(
  file: File,
  isFolder: boolean | undefined
): { status: "waiting" } | { status: "failed"; failure: UploadFailure } {
  if (isFolder) {
    return { status: "failed", failure: { reason: "folder" } }
  }
  return file.size > MAX_IMAGE_SIZE
    ? {
        status: "failed",
        failure: { reason: "refused", error: IMAGE_TOO_LARGE },
      }
    : { status: "waiting" }
}
