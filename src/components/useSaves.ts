import { useCallback, useEffect, useState } from "react";
import { backupSaves, gameSaves, onSavesBackup, restoreSaves, type GameSaves, type SavesCopy } from "../lib/api";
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
}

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
  };
}
