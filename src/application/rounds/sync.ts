import { isNetworkError, toError } from "../../shared/errors/errors";
import type { RoundInsert } from "../../domain/clinical/models";

import type { ErrorLike } from "../../shared/errors/errors";
import type { OutboxItem } from "../../infrastructure/storage/db";

export interface RoundSyncPorts {
  insert(round: RoundInsert): PromiseLike<{ error: ErrorLike | null }>;
  enqueue(item: OutboxItem): PromiseLike<unknown>;
  pending(userId: string): PromiseLike<OutboxItem[]>;
  remove(id: number): PromiseLike<unknown>;
  flag(
    id: number,
    changes: Pick<OutboxItem, "tries" | "lastError">,
  ): PromiseLike<unknown>;
}

export type SaveResult = "saved" | "queued";

export function createRoundSync(ports: RoundSyncPorts) {
  /**
   * Save a round. If the server can't be reached, keep it on this device and send it later.
   * The round's id is created on the device, so a retry can never make a duplicate.
   */
  async function saveRound(
    round: RoundInsert,
    userId: string,
  ): Promise<SaveResult> {
    const { error } = await ports.insert(round);
    if (!error || error.code === "23505") return "saved"; // 23505 = this exact round was already saved
    if (isNetworkError(error)) {
      await ports.enqueue({
        userId,
        payload: round,
        createdAt: Date.now(),
        tries: 0,
      });
      return "queued";
    }
    throw toError(error);
  }

  // Only one sender at a time. A reconnect during a send must not be lost:
  // the current sender makes another pass when it finishes its in-flight work.
  let activeFlush: { userId: string; retryRequested: boolean } | null = null;

  /** Try to send everything waiting for this user. Returns how many were sent. */
  async function flushOutbox(userId: string): Promise<number> {
    if (activeFlush) {
      if (activeFlush.userId === userId) activeFlush.retryRequested = true;
      else activeFlush.retryRequested = false;
      return 0;
    }
    const current = { userId, retryRequested: false };
    activeFlush = current;
    let sent = 0;
    try {
      do {
        current.retryRequested = false;
        const items = await ports.pending(userId);
        for (const it of items) {
          const { error } = await ports.insert(it.payload);
          if (!error || error.code === "23505") {
            await ports.remove(it.id!);
            sent++;
            continue;
          }
          if (isNetworkError(error)) break;
          // Keep and flag entries refused by the server.
          await ports.flag(it.id!, {
            tries: it.tries + 1,
            lastError: toError(error).message,
          });
        }
      } while (current.retryRequested);
      return sent;
    } finally {
      activeFlush = null;
    }
  }

  async function discardOutboxItem(id: number): Promise<void> {
    await ports.remove(id);
  }

  return { saveRound, flushOutbox, discardOutboxItem };
}
