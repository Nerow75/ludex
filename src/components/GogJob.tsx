import { gogInstallCancel, gogInstallPause, gogInstallResume, type GogProgress } from "../lib/api";
import { gogPercent, gogProgressText, jobActive } from "../lib/gog";
import { t } from "../lib/i18n";
import type { SectionContext } from "../lib/sections";

interface Props {
  job: GogProgress;
  ctx: SectionContext;
  onDismiss: () => void;
  onRetry: () => void;
}

export function GogJob({ job, ctx, onDismiss, onRetry }: Props) {
  const g = t.library.gog;
  const percent = gogPercent(job);
  const active = jobActive(job);
  const game = job.gameId ? ctx.games.find((x) => x.id === job.gameId) : undefined;
  const failed = job.phase === "failed";
  return (
    <div className={`gog__job is-${job.phase}`}>
      {(job.phase === "downloading" || job.phase === "paused") && (
        <div
          className="gog__bar"
          role="progressbar"
          aria-label={g.downloading(null)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent ?? undefined}
        >
          <span style={{ width: `${percent ?? 0}%` }} />
        </div>
      )}
      <b className="gog__title">{job.title}</b>
      <p className="gog__state" role={failed ? "alert" : "status"}>{gogProgressText(job)}</p>
      <div className="gog__actions">
        {job.phase === "downloading" && (
          <button type="button" className="btn-ghost" data-nav onClick={() => gogInstallPause(job.id).catch(() => {})}>{g.pause}</button>
        )}
        {job.phase === "paused" && (
          <button type="button" className="btn-ghost" data-nav onClick={() => gogInstallResume(job.id).catch(() => {})}>{g.resume}</button>
        )}
        {active && job.phase !== "installing" && job.phase !== "verifying" && (
          <button type="button" className="btn-ghost" data-nav onClick={() => gogInstallCancel(job.id).catch(() => {})}>{g.cancel}</button>
        )}
        {game && job.phase === "done" && (
          <button type="button" className="btn-ghost" data-nav onClick={() => ctx.openGame(game)}>{g.openGame}</button>
        )}
        {failed && (
          <button type="button" className="btn-ghost" data-nav onClick={onRetry}>{g.retry}</button>
        )}
        {!active && (
          <button type="button" className="btn-ghost" data-nav onClick={onDismiss}>{g.dismiss}</button>
        )}
      </div>
    </div>
  );
}
