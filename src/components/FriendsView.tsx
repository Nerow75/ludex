import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { addFriend, loadFriends, loadHub, MAX_CARD_NAME, removeFriend, restoreFriend, savePlayerCard, type CardOptions, type Friend, type Friends, type Game, type HubView as Hub } from "../lib/api";
import { formatAchievements, formatDate, formatPlaytime } from "../lib/format";
import { cardGameCount, commonPlatforms, compareGames, friendGameCount, longestPlay, samePlatforms, sharesPlaytime, theirDetail, theirPlatforms, type SharedGame, type TheirGame } from "../lib/friends";
import { t } from "../lib/i18n";
import type { SectionContext } from "../lib/sections";
import { platformsLabel } from "../lib/versions";
import { Cover } from "./Cover";
import { useDialog } from "./focus";
import { HubView } from "./HubView";
import { CloseIcon } from "./Icons";
import { Switch } from "./SettingsView";
import { EmptyState } from "./States";

const PAGE = 60;
const VIEWS = ["common", "them", "me"] as const;
type View = (typeof VIEWS)[number];

export function FriendsView({ games, openGame, showUndo }: SectionContext) {
  const [info, setInfo] = useState<Friends | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [hub, setHub] = useState<Hub | null>(null);
  const [tab, setTab] = useState<"online" | "cards">("online");
  const count = games.length;
  const tx = t.activity.friends;

  useEffect(() => {
    let alive = true;
    loadFriends()
      .then((f) => alive && setInfo(f))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [count]);

  useEffect(() => {
    let alive = true;
    loadHub()
      .then((h) => alive && setHub(h))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const add = () => {
    setError(null);
    addFriend()
      .then((added) => {
        if (!added) return;
        setInfo(added.view);
        setChosen(added.id);
        const name = added.view.friends.find((f) => f.id === added.id)?.name ?? "";
        setSaid(added.updated ? tx.updated(name) : tx.added(name));
      })
      .catch((e) => setError(String(e)));
  };

  const remove = (friend: Friend) => {
    setError(null);
    removeFriend(friend.id)
      .then((f) => {
        setInfo(f);
        setSaid("");
        showUndo(tx.removed(friend.name), () => {
          restoreFriend()
            .then((back) => {
              setInfo(back);
              setChosen(friend.id);
            })
            .catch((e) => setError(String(e)));
        });
      })
      .catch((e) => setError(String(e)));
  };

  const friends = info?.friends ?? [];
  const online = hub?.available === true && tab === "online";
  const friend = friends.find((f) => f.id === chosen) ?? friends[0];
  const actions = (
    <>
      <button type="button" className="btn-ghost" data-nav disabled={!info} onClick={() => setWriting(true)}>{tx.makeCard}</button>
      <button type="button" className="btn-ghost" data-nav disabled={!info} onClick={add}>{tx.add}</button>
    </>
  );

  return (
    <section className="friends" aria-label={tx.title}>
      <div className="bar">
        <h2>
          {tx.title}
          {friends.length > 0 && !online && (
            <span>
              <span className="sr-only">, </span>
              {friends.length}
            </span>
          )}
        </h2>
        {friends.length > 0 && !online && <div className="friends__acts">{actions}</div>}
      </div>
      {hub?.available && (
        <div className="friends__bar">
          <div className="seg" role="group" aria-label={t.activity.hub.tabs.label}>
            <button type="button" data-nav aria-pressed={online} onClick={() => setTab("online")}>{t.activity.hub.tabs.online}</button>
            <button type="button" data-nav aria-pressed={!online} onClick={() => setTab("cards")}>{t.activity.hub.tabs.cards}</button>
          </div>
        </div>
      )}
      {online && <HubView hub={hub} onHub={setHub} games={games} openGame={openGame} />}
      {error && <p className="set__msg is-error" role="alert">{error}</p>}
      <p className={said ? "friends__note" : "sr-only"} role="status">{said}</p>
      {!online && info && friends.length === 0 && (
        <EmptyState title={tx.emptyTitle} action={<div className="empty__acts">{actions}</div>}>{tx.emptyBody}</EmptyState>
      )}
      {!online && friend && (
        <>
          <ul className="friends__list" aria-label={tx.title}>
            {friends.map((f) => (
              <li key={f.id}>
                <button type="button" className="friend" data-nav aria-pressed={f === friend} onClick={() => setChosen(f.id)}>
                  <span className="friend__mark" aria-hidden="true">{[...f.name][0].toUpperCase()}</span>
                  <span className="friend__text">
                    <span>{f.name}</span>
                    <small>{tx.cardOf(friendGameCount(f), formatDate(f.created))}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Compare key={friend.id} friend={friend} games={games} openGame={openGame} onRemove={() => remove(friend)} />
        </>
      )}
      {writing && info && (
        <CardDialog
          games={games}
          name={info.name}
          options={info.options}
          onClose={() => setWriting(false)}
          onSaved={(name, options) => setInfo((f) => f && { ...f, name, options })}
        />
      )}
    </section>
  );
}

function Compare({ friend, games, openGame, onRemove }: { friend: Friend; games: Game[]; openGame: (game: Game) => void; onRemove: () => void }) {
  const [view, setView] = useState<View>("common");
  const [limit, setLimit] = useState(PAGE);
  const result = useMemo(() => compareGames(games, friend), [games, friend]);
  const tx = t.activity.friends;
  const label: Record<View, string> = { common: tx.common, them: tx.onlyThem(friend.name), me: tx.onlyMe };
  const size: Record<View, number> = { common: result.common.length, them: result.onlyThem.length, me: result.onlyMe.length };
  const longest = longestPlay(result.common);
  const timed = sharesPlaytime(friend);

  return (
    <>
      <div className="friends__bar">
        <div className="seg" role="group" aria-label={tx.compareWith(friend.name)}>
          {VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              data-nav
              aria-pressed={view === v}
              onClick={() => {
                setView(v);
                setLimit(PAGE);
              }}
            >
              {label[v]} <em>{size[v]}</em>
            </button>
          ))}
        </div>
        <button type="button" className="btn-ghost set__small" data-nav onClick={onRemove} aria-label={tx.removeLabel(friend.name)}>{tx.remove}</button>
      </div>
      {size[view] === 0 ? (
        <p className="friends__note">{tx.none[view]}</p>
      ) : (
        <ul className="friends__games" aria-label={label[view]}>
          {view === "common" && result.common.slice(0, limit).map((s) => <CommonRow key={s.key} shared={s} friend={friend.name} longest={longest} timed={timed} onOpen={() => openGame(s.mine)} />)}
          {view === "them" && result.onlyThem.slice(0, limit).map((s) => <TheirRow key={s.key} theirs={s.theirs} timed={timed} />)}
          {view === "me" && result.onlyMe.slice(0, limit).map((g) => (
            <li key={g.id}>
              <button type="button" className="fgame" data-nav onClick={() => openGame(g)}>
                <Cover game={g} className="hist__cover" />
                <span className="fgame__name">
                  <span>{g.title}</span>
                  <small>{platformsLabel(g)}</small>
                </span>
                <span className="fgame__time">{formatPlaytime(g.playtimeMinutes)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {size[view] > limit && (
        <button type="button" className="btn-ghost friends__more" data-nav onClick={() => setLimit((n) => n + PAGE)}>{tx.more(size[view] - limit)}</button>
      )}
    </>
  );
}

function Played({ who, minutes, detail, longest, theirs = false }: { who: string; minutes: number | null; detail: string | null; longest: number; theirs?: boolean }) {
  return (
    <span className={`fgame__play ${theirs ? "is-theirs" : ""}`}>
      <span><span>{who}</span> <b>{formatPlaytime(minutes)}</b></span>
      <span className="fgame__meter" aria-hidden="true"><span style={{ width: `${((minutes ?? 0) / longest) * 100}%` }} /></span>
      {detail && <small>{detail}</small>}
    </span>
  );
}

function CommonRow({ shared, friend, longest, timed, onOpen }: { shared: SharedGame; friend: string; longest: number; timed: boolean; onOpen: () => void }) {
  const { mine, theirs } = shared;
  const tx = t.activity.friends;
  const own = mine.achievements;
  return (
    <li>
      <button type="button" className="fgame fgame--common" data-nav onClick={onOpen}>
        <Cover game={mine} className="hist__cover" />
        <span className="fgame__name">
          <span>{mine.title}</span>
          <small>{samePlatforms(shared) ? commonPlatforms(shared) : tx.elsewhere(platformsLabel(mine), friend, theirPlatforms(theirs))}</small>
        </span>
        <Played who={tx.you} minutes={mine.playtimeMinutes} detail={own && tx.achievements(formatAchievements(own.unlocked, own.total))} longest={longest} />
        {timed ? (
          <Played who={friend} minutes={theirs.minutes} detail={theirDetail(theirs)} longest={longest} theirs />
        ) : (
          <span className="fgame__play"><small>{tx.timeNotShared}</small>{theirDetail(theirs) && <small>{theirDetail(theirs)}</small>}</span>
        )}
      </button>
    </li>
  );
}

function TheirRow({ theirs, timed }: { theirs: TheirGame; timed: boolean }) {
  return (
    <li className="fgame">
      <span className="hist__cover recap__nocover" aria-hidden="true" />
      <span className="fgame__name">
        <span>{theirs.title}</span>
        <small>{[theirPlatforms(theirs), theirDetail(theirs)].filter(Boolean).join(" · ")}</small>
      </span>
      {timed && <span className="fgame__time">{formatPlaytime(theirs.minutes)}</span>}
    </li>
  );
}

interface CardDialogProps {
  games: Game[];
  name: string;
  options: CardOptions;
  onClose: () => void;
  onSaved: (name: string, options: CardOptions) => void;
}

function CardDialog({ games, name: initial, options: before, onClose, onSaved }: CardDialogProps) {
  const [name, setName] = useState(initial);
  const [options, setOptions] = useState(before);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const tx = t.activity.friends.card;
  useDialog(root, onClose);

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setMsg(null);
    savePlayerCard(name, options)
      .then((file) => {
        if (!file) return;
        onSaved(name.trim(), options);
        setMsg({ text: tx.saved(file), error: false });
      })
      .catch((err) => setMsg({ text: String(err), error: true }))
      .finally(() => setBusy(false));
  };

  const toggle = (key: keyof CardOptions) => (
    <Switch label={tx.options[key].label} detail={tx.options[key].detail} checked={options[key]} onChange={(v) => setOptions((o) => ({ ...o, [key]: v }))} />
  );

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
      <div className="report__box" ref={root} role="dialog" aria-modal="true" aria-labelledby="card-title">
        <header className="report__head">
          <h2 id="card-title">{tx.title}</h2>
          <button type="button" className="btn-icon" aria-label={tx.close} title={tx.close} onClick={onClose}>
            <CloseIcon />
          </button>
        </header>
        <form className="pcard" onSubmit={save}>
          <p>{tx.intro}</p>
          <label className="pcard__name">
            <span>{tx.name}</span>
            <input className="inline-input" value={name} maxLength={MAX_CARD_NAME} onChange={(e) => setName(e.target.value)} spellCheck={false} autoComplete="off" />
          </label>
          <div className="pcard__options">
            {toggle("playtime")}
            {toggle("progress")}
            {toggle("achievements")}
            {toggle("unlisted")}
          </div>
          <p className="friends__note">{tx.content(cardGameCount(games, options))}</p>
          <button type="submit" className="btn-ghost set__small is-primary" disabled={busy || !name.trim()}>{tx.save}</button>
        </form>
        <p className={`set__msg ${msg?.error ? "is-error" : ""}`} role="status">{msg?.text}</p>
      </div>
    </div>,
    document.body,
  );
}
