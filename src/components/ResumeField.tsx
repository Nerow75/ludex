import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { MAX_RESUME } from "../lib/api";
import { t } from "../lib/i18n";

interface Props {
  initial?: string;
  label: string;
  focus?: boolean;
  cancel: string;
  onSave: (text: string) => Promise<void>;
  onCancel: () => void;
  children?: ReactNode;
}

export function ResumeField({ initial = "", label, focus = false, cancel, onSave, onCancel, children }: Props) {
  const text = t.fiche.resume;
  const [value, setValue] = useState(initial);
  const saving = useRef(false);
  const ready = value.trim() !== initial.trim();
  const save = () => {
    if (!ready || saving.current) return;
    saving.current = true;
    void onSave(value).finally(() => (saving.current = false));
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    e.stopPropagation();
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      save();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    }
  };
  return (
    <>
      <textarea
        className="inline-input resume-field"
        rows={3}
        value={value}
        maxLength={MAX_RESUME}
        aria-label={label}
        placeholder={text.placeholder}
        title={initial ? text.editHint : text.fieldHint}
        autoFocus={focus}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="resume-acts">
        <button type="button" className="btn-ghost set__small is-primary" data-nav disabled={!ready} onClick={save}>{text.save}</button>
        <button type="button" className="btn-ghost set__small" data-nav onClick={onCancel}>{cancel}</button>
        {children}
      </div>
    </>
  );
}
