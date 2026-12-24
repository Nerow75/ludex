import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { chooseProfilePhoto, MAX_CARD_NAME, saveProfile, type Profile } from "../lib/api";
import { t } from "../lib/i18n";
import { markSize } from "../lib/mark";
import { CATS, cleanName, PHOTO, shownCat, shownPhoto } from "../lib/profile";
import { useDialog } from "./focus";
import { CloseIcon, ImageIcon, LudexMark } from "./Icons";

export function Avatar({ profile, size, className = "" }: { profile: Profile; size: number; className?: string }) {
  const photo = shownPhoto(profile);
  return (
    <span className={`avatar ${className}`} data-cat={photo ? undefined : shownCat(profile.avatar)} style={{ width: size, height: size }} aria-hidden="true">
      {photo ? <img src={photo} alt="" draggable={false} /> : <LudexMark size={markSize(size * 0.75)} />}
    </span>
  );
}

interface FormProps {
  value: Profile;
  onChange: (value: Profile) => void;
  onError: (error: string | null) => void;
  photo?: boolean;
}

export function ProfileForm({ value, onChange, onError, photo = true }: FormProps) {
  const tx = t.welcome.profile;
  const latest = useRef(value);
  latest.current = value;
  const pickPhoto = () => {
    onError(null);
    chooseProfilePhoto()
      .then((saved) => saved && onChange({ ...latest.current, avatar: saved.avatar, photo: saved.photo }))
      .catch((e) => onError(String(e)));
  };
  return (
    <div className="profile">
      <label className="profile__field">
        <span>{tx.name}</span>
        <input
          className="inline-input profile__name"
          value={value.name}
          maxLength={MAX_CARD_NAME}
          placeholder={tx.placeholder}
          spellCheck={false}
          autoComplete="off"
          data-nav
          onChange={(e) => onChange({ ...value, name: e.target.value })}
        />
      </label>
      <div className="profile__field">
        <span id="profile-picture">{tx.picture}</span>
        <div className="profile__cats" role="radiogroup" aria-labelledby="profile-picture">
          {CATS.map((cat) => (
            <button key={cat} type="button" role="radio" className="profile__cat" data-nav aria-checked={value.avatar === cat} aria-label={tx.cats[cat]} title={tx.cats[cat]} onClick={() => onChange({ ...value, avatar: cat })}>
              <Avatar profile={{ name: "", avatar: cat, photo: null }} size={48} />
            </button>
          ))}
          {value.photo && (
            <button type="button" role="radio" className="profile__cat" data-nav aria-checked={value.avatar === PHOTO} aria-label={tx.ownPhoto} title={tx.ownPhoto} onClick={() => onChange({ ...value, avatar: PHOTO })}>
              <Avatar profile={{ ...value, avatar: PHOTO }} size={48} />
            </button>
          )}
        </div>
        {photo && <button type="button" className="btn-ghost set__small profile__photo" data-nav onClick={pickPhoto}><ImageIcon />{tx.photo}</button>}
      </div>
    </div>
  );
}

export function ProfileDialog({ profile, onSaved, onClose }: { profile: Profile; onSaved: (profile: Profile) => void; onClose: () => void }) {
  const [value, setValue] = useState(profile);
  const [error, setError] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const tx = t.welcome.profile;
  useDialog(root, onClose);
  useEffect(() => root.current?.querySelector<HTMLInputElement>(".profile__name")?.focus(), []);
  const save = () =>
    saveProfile(cleanName(value.name), value.avatar)
      .then((saved) => {
        onSaved(saved);
        onClose();
      })
      .catch((e) => setError(String(e)));
  return createPortal(
    <div
      className="report"
      onMouseDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="report__box profile__box" ref={root} role="dialog" aria-modal="true" aria-labelledby="profile-title">
        <header className="report__head">
          <h2 id="profile-title">{tx.edit}</h2>
          <button type="button" className="btn-icon" aria-label={tx.close} title={tx.close} onClick={onClose}><CloseIcon /></button>
        </header>
        <form
          className="profile__form"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <Avatar profile={value} size={112} />
          <ProfileForm value={value} onChange={setValue} onError={setError} />
          <p className="set__note profile__note">{tx.card}</p>
          {error && <p className="set__msg is-error" role="alert">{error}</p>}
          <div className="set__acts profile__acts">
            <button type="submit" className="btn-ghost set__small is-primary">{tx.save}</button>
            <button type="button" className="btn-ghost set__small" onClick={onClose}>{tx.cancel}</button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
