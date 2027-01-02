import { IMAGE_TOO_LARGE, MAX_IMAGE_SIZE } from "../../../images/formats"
import { isRefusal } from "../texts/use-error-text"

/** How many files are sent at a time. The others wait. */
export const SENT_AT_ONCE = 3

/**
 * How long a cancelled file waits to hear how much of it is sent, in
 * milliseconds. Chromium says so every 100, and nothing when little has changed.
 */
export const REPORTED_WITHIN = 200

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

/**
 * `isCutOff` when the server cannot have the whole file. An error of the server
 * does not say whether the image is stored: it can come after that, and also
 * from a proxy.
 */
export function toUploadFailure(
  error: unknown,
  isCutOff: boolean
): UploadFailure {
  if (!isRefusal(error)) {
    return { reason: "no_answer", mayBeStored: !isCutOff }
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
  /**
   * With `isSent`, all of it was sent before it could be stopped, so that it has
   * to be deleted. Without, the next report of its progress decides that.
   */
  | { status: "cancelling"; isSent: boolean }
  | { status: "done"; image: Image }
  | { status: "failed"; failure: UploadFailure }

export type Upload<Image> = {
  id: string
  file: File
  /** The id of who chose it. Missing until the server has said who that is. */
  user?: string
} & Progress<Image>

export type UploadState<Image> = {
  /** Those of the signed-in user, in the order in which they were added. */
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
 *
 * Someone else can sign in while it exists, because Medusa does not load the
 * admin again for that. So it asks the server who is signed in before it sends
 * or deletes anything, and forgets the files of everyone else.
 */
export class UploadQueue<Image> {
  private readonly send: SendFile<Image>
  private readonly remove: (image: Image) => Promise<unknown>
  private readonly readUser: () => Promise<string>
  /** Also those that are not shown, as long as it is not sure whose they are. */
  private all: readonly Upload<Image>[] = []
  private state: UploadState<Image> = { uploads: [], changes: 0 }
  private readonly listeners = new Set<() => void>()
  /** Of the requests that run. */
  private readonly stops = new Map<string, AbortController>()
  private lastId = 0
  /** Who is signed in, as far as it is known. */
  private user: string | undefined
  /** How often the server was asked for that, and which answer counts. */
  private asked = 0
  private answered = 0

  constructor(options: {
    send: SendFile<Image>
    /** Deletes an image that was stored before it was cancelled. */
    remove: (image: Image) => Promise<unknown>
    /** Gives the id of the signed-in user, or throws. */
    readUser: () => Promise<string>
  }) {
    this.send = options.send
    this.remove = options.remove
    this.readUser = options.readUser
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  readonly getState = (): UploadState<Image> => this.state

  isBusy(): boolean {
    return this.all.some(isRunning)
  }

  /**
   * Shows nothing that is there until `checkUser` says whose it is. Call it when
   * a screen opens, because someone else can have signed in meanwhile.
   */
  hide(): void {
    this.user = undefined
    // An answer that is on its way is from before.
    this.answered = ++this.asked
    // Of the others, nobody can say any more who chose them.
    this.update(this.all.filter(({ user }) => user !== undefined))
  }

  /**
   * Asks who is signed in, and goes on with their files. Those of another user
   * are stopped and forgotten. It throws when there is no answer.
   */
  async checkUser(): Promise<void> {
    await this.identify()
    this.startWaiting()
  }

  /** Gives the ids of the new uploads, in the order of the files. */
  add(chosen: ChosenFile[]): string[] {
    const added = chosen.map(
      ({ file, isFolder }): Upload<Image> => ({
        id: String(++this.lastId),
        file,
        user: this.user,
        ...firstProgress(file, isFolder),
      })
    )
    this.update([...this.all, ...added])
    void this.sendNext()
    return added.map(({ id }) => id)
  }

  /**
   * Leaves no image behind. A file that is not sent completely is not stored.
   * One that is could be, whatever happens to the request, so its answer is
   * waited for and the image deleted. When that cannot be done, the list says so.
   *
   * What is known of the progress is from a moment ago, and the rest of a file
   * can have been sent since. So a request is stopped after the next report.
   */
  cancel(id: string): void {
    const status = this.find(id)?.status
    if (status === "waiting") {
      this.drop(id)
    } else if (status === "storing") {
      this.set(id, { status: "cancelling", isSent: true })
    } else if (status === "sending") {
      this.set(id, { status: "cancelling", isSent: false })
      setTimeout(() => this.stopUnsent(id), REPORTED_WITHIN)
    }
  }

  private stopUnsent(id: string): void {
    const upload = this.find(id)
    if (upload?.status === "cancelling" && !upload.isSent) {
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
      void this.sendNext()
    }
  }

  /** Takes those out of the list that are in the library. */
  clearDone(): void {
    const left = this.all.filter(({ status }) => status !== "done")
    if (left.length < this.all.length) {
      this.update(left)
    }
  }

  /** Without knowing the user, what waits fails and is not sent later. */
  private async sendNext(): Promise<void> {
    if (!this.all.some(({ status }) => status === "waiting")) {
      return
    }
    try {
      await this.checkUser()
    } catch (error) {
      const failure = toUploadFailure(error, true)
      this.update(
        this.all.map((upload) =>
          upload.status === "waiting"
            ? { ...upload, status: "failed", failure }
            : upload
        )
      )
    }
  }

  private async identify(): Promise<void> {
    const turn = ++this.asked
    let user: string
    try {
      user = await this.readUser()
    } catch (error) {
      if (turn < this.answered) {
        return
      }
      throw error
    }
    if (turn < this.answered) {
      return
    }
    this.answered = turn
    this.user = user

    const isOthers = (upload: Upload<Image>) =>
      upload.user !== undefined && upload.user !== user
    const others = this.all.filter(isOthers)
    this.update(
      this.all
        .filter((upload) => !isOthers(upload))
        .map((upload) => ({ ...upload, user }))
    )
    others.forEach(({ id }) => this.stops.get(id)?.abort())
  }

  /** Right after the user is known, and not later. */
  private startWaiting(): void {
    for (const upload of this.all) {
      if (this.stops.size >= SENT_AT_ONCE) {
        return
      }
      if (
        upload.status === "waiting" &&
        upload.user !== undefined &&
        upload.user === this.user
      ) {
        void this.run(upload)
      }
    }
  }

  private async run({ id, file, user }: Upload<Image>): Promise<void> {
    const stop = new AbortController()
    this.stops.set(id, stop)
    this.set(id, { status: "sending", sent: 0 })
    const answer = await this.send(file, {
      signal: stop.signal,
      onProgress: (sent) => {
        const status = this.find(id)?.status
        if (status === "sending") {
          this.set(
            id,
            sent < 1 ? { status: "sending", sent } : { status: "storing" }
          )
        } else if (status === "cancelling" && sent < 1) {
          this.stopUnsent(id)
        } else if (status === "cancelling") {
          this.set(id, { status: "cancelling", isSent: true })
        }
      },
    })
    await this.finish(id, user, answer)
    this.stops.delete(id)
    void this.sendNext()
  }

  private async finish(
    id: string,
    user: string | undefined,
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
    } else if (await this.removeFor(user, answer.image)) {
      this.drop(id)
    } else {
      this.set(id, { status: "failed", failure: { reason: "not_cancelled" } })
    }
    this.countChange()
  }

  /** Only as the user who uploaded it. */
  private async removeFor(
    user: string | undefined,
    image: Image
  ): Promise<boolean> {
    try {
      await this.identify()
      if (user !== this.user) {
        return false
      }
      await this.remove(image)
      return true
    } catch {
      return false
    }
  }

  private find(id: string): Upload<Image> | undefined {
    return this.all.find((upload) => upload.id === id)
  }

  /** Does nothing for one that is not in the list any more. */
  private set(id: string, progress: Progress<Image>): void {
    this.update(
      this.all.map((upload) =>
        upload.id === id
          ? { id, file: upload.file, user: upload.user, ...progress }
          : upload
      )
    )
  }

  private drop(id: string): void {
    this.update(this.all.filter((upload) => upload.id !== id))
  }

  private countChange(): void {
    this.update(this.all, this.state.changes + 1)
  }

  private update(
    all: readonly Upload<Image>[],
    changes = this.state.changes
  ): void {
    this.all = all
    this.state = {
      uploads: all.filter(
        ({ user }) => user === undefined || user === this.user
      ),
      changes,
    }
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
