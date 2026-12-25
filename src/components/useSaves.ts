import { useCallback, useEffect, useState } from "react";
import { backupSaves, deleteSaveCopy, gameSaves, keepSaveCopy, onSavesBackup, restoreSaves, type GameSaves, type SavesCopy } from "../lib/api";
import { formatBytes, formatDateTime } from "../lib/format";
import { t } from "../lib/i18n";

export type SavesMessage = { text: string; error?: boolean } | null;

export interface SavesState {
  saves: GameSaves | null;
  busy: boolean;
  message: SavesMessage;
  fail: (e: unknown) => void;
  backup: () => Promise<void>;
  restore: (copy: SavesCopy) => Promise<void>;
  keep: (copy: SavesCopy, kept: boolean, name: string) => Promise<boolean>;
  remove: (copy: SavesCopy) => Promise<boolean>;
}

export const copyTitle = (copy: SavesCopy): string => copy.name ?? formatDateTime(copy.created);

export function useSaves(gameId: string, playing: boolean): SavesState {
  const [saves, setSaves] = useState<GameSaves | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<SavesMessage>(null);
  const fail = useCallback((e: unknown) => setMessage({ text: String(e), error: true }), []);

  const reload = useCallback(() => {
    let alive = true;
    gameSaves(gameId)
      .then((s) => alive && setSaves(s))
      .catch((e) => alive && fail(e));
    return () => {
      alive = false;
    };
  }, [gameId, fail]);

  useEffect(() => reload(), [reload, playing]);

  useEffect(() => {
    const off = onSavesBackup((e) => {
      if (e.id === gameId) reload();
    });
    return () => {
      off.then((f) => f());
    };
  }, [gameId, reload]);

  const run = async (job: () => Promise<string>) => {
    setBusy(true);
    setMessage(null);
    try {
      setMessage({ text: await job() });
      reload();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const change = async (job: Promise<SavesCopy[]>, done: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const copies = await job;
      setSaves((s) => s && { ...s, copies });
      setMessage({ text: done });
      return true;
    } catch (e) {
      fail(e);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const text = t.fiche.saves;
  return {
    saves,
    busy,
    message,
    fail,
    backup: () =>
      run(async () => {
        const out = await backupSaves(gameId);
        return out.unchanged ? text.unchanged : text.done(text.files(out.copy.files), formatBytes(out.copy.size));
      }),
    restore: (copy) =>
      run(async () => {
        const out = await restoreSaves(gameId, copy.id);
        return text.restored(formatDateTime(copy.created), text.files(out.restored), out.safety ? text.safety : "");
      }),
    keep: (copy, kept, name) => change(keepSaveCopy(gameId, copy.id, kept, name), kept ? (name.trim() ? text.named(name.trim()) : text.keptDone) : text.releasedDone),
    remove: (copy) => change(deleteSaveCopy(gameId, copy.id), text.deleted),
  };
}
