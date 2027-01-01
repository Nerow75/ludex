import type { Game } from "../lib/api";
import { formatDuration } from "../lib/format";
import { t } from "../lib/i18n";
import { Cover } from "./Cover";
import { ResumeField } from "./ResumeField";

interface Props {
  game: Game;
  secs: number;
  onSave: (text: string) => Promise<void>;
  onQuiet: () => void;
  onClose: () => void;
}

export function ResumeAsk({ game, secs, onSave, onQuiet, onClose }: Props) {
  const text = t.fiche.resume;
  return (
    <aside className="tour resume-ask" aria-label={text.ask(game.title)}>
      <Cover game={game} />
      <div className="tour__text" role="status">
        <b>{text.ask(game.title)}</b>
        <p>{text.askDetail(formatDuration(secs))}</p>
      </div>
      <ResumeField label={text.fieldLabel(game.title)} cancel={text.skip} onSave={onSave} onCancel={onClose}>
        <button type="button" className="tour__stop" onClick={onQuiet}>{text.quiet}</button>
      </ResumeField>
    </aside>
  );
}
