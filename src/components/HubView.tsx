import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  HUB_REASONS,
  hubAppeal,
  hubChangeKey,
  hubDelete,
  hubExport,
  hubFind,
  hubFriend,
  hubInvite,
  hubInviteNeeded,
  hubModerate,
  hubModerateGuide,
  hubModerateReview,
  hubOpenKey,
  hubQueue,
  hubReport,
  hubSaveKey,
  hubSetModerator,
  hubSignOut,
  hubSignUp,
  hubUpdateProfile,
  openHubRules,
  refreshHub,
  type Game,
  type HubFriendAction,
  type HubMe,
  type HubModeration,
  type HubPerson,
  type HubProfile,
  type HubQueue,
  type HubReason,
  type HubStats,
  type HubTopGame,
  type HubView as Hub,
  type ReviewDecision,
} from "../lib/api";
import { formatDate, formatPlaytime } from "../lib/format";
import { friendCodeText, groupPeople, personLine, statTiles } from "../lib/hub";
import { t } from "../lib/i18n";
import { useDialog } from "./focus";
import { CloseIcon } from "./Icons";
import { MyGuides } from "./PlayerGuides";
import { FriendReviews, MemberReviewList } from "./PlayerReviews";
import { Switch } from "./SettingsView";
import { EmptyState } from "./States";

const KEY_SAVED = "ludex.hubKeySaved";
const keySaved = () => localStorage.getItem(KEY_SAVED) === "1";
const setKeySaved = (saved: boolean) => (saved ? localStorage.setItem(KEY_SAVED, "1") : localStorage.removeItem(KEY_SAVED));

type Open = { kind: "form" } | { kind: "account" } | { kind: "mod" } | { kind: "person"; person: HubPerson } | null;

export function HubView({ hub, onHub, games, openGame }: { hub: Hub; onHub: (hub: Hub) => void; games: readonly Game[]; openGame: (game: Game) => void }) {
  const [open, setOpen] = useState<Open>(null);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(keySaved);
  const tx = t.activity.hub;

  useEffect(() => {
    let alive = true;
    refreshHub()
      .then((next) => alive && onHub(next))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [onHub]);

  const run = async (task: () => Promise<Hub | null | void>, message = "") => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    setSaid("");
    try {
      const next = await task();
      if (next) onHub(next);
      setSaid(message);
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const markKey = (value: boolean) => {
    setKeySaved(value);
    setSaved(value);
  };
  const saveKey = () =>
    run(async () => {
      const file = await hubSaveKey();
      if (!file) return;
      markKey(true);
      setTimeout(() => setSaid(tx.key.saved(file)));
    });

  const messages = (
    <>
      {error && <p className="set__msg is-error" role="alert">{error}</p>}
      <p className={said ? "friends__note" : "sr-only"} role="status">{said}</p>
    </>
  );
  const form = open?.kind === "form" && (
    <ProfileForm
      me={hub.snapshot?.me ?? null}
      onClose={() => setOpen(null)}
      onDone={(next, created) => {
        if (created) markKey(false);
        onHub(next);
        setOpen(null);
      }}
    />
  );

  if (!hub.signedIn || !hub.snapshot) {
    return (
      <>
        {messages}
        {hub.problem && <p className="set__msg is-error" role="alert">{hub.problem}</p>}
        <EmptyState
          title={tx.title}
          action={
            <div className="empty__acts">
              <button type="button" className="btn-ghost is-primary set__small" data-nav onClick={() => setOpen({ kind: "form" })}>{tx.create}</button>
              <button type="button" className="btn-ghost set__small" data-nav disabled={busy} onClick={() => run(async () => { const next = await hubOpenKey(); if (next) markKey(true); return next; })}>{tx.haveOne}</button>
              <button type="button" className="btn-ghost set__small" data-nav onClick={() => run(openHubRules)}>{tx.rules}</button>
            </div>
          }
        >
          {tx.intro}
        </EmptyState>
        {form}
      </>
    );
  }

  const { me, people, at } = hub.snapshot;
  const { asking, friends, asked } = groupPeople(people.people);
  const act = (person: HubPerson, action: HubFriendAction) => run(() => hubFriend(person.id, action));
  const shown = open?.kind === "person" ? (people.people.find((p) => p.id === open.person.id) ?? open.person) : null;
  const off = busy || hub.offline;

  return (
    <>
      {hub.problem && (
        <div className="hub__panel" role="status">
          <p>{hub.offline ? tx.offline(formatDate(at)) : hub.problem}</p>
          <button type="button" className="btn-ghost set__small" data-nav disabled={busy} onClick={() => run(refreshHub)}>{tx.retry}</button>
        </div>
      )}
      {messages}
      {me.suspension && <Suspended me={me} busy={off} onAppeal={(text) => run(() => hubAppeal(text))} />}
      {me.notice && <p className="hub__panel is-warning">{tx.notice(me.notice)}</p>}
      {me.hidden && <p className="hub__panel is-warning">{tx.noticeHidden}</p>}
      {!saved && (
        <div className="hub__panel">
          <h3>{tx.key.title}</h3>
          <p>{tx.key.body}</p>
          <button type="button" className="btn-ghost set__small is-primary" data-nav disabled={busy} onClick={saveKey}>{tx.key.save}</button>
        </div>
      )}
      <div className="hub__me">
        <Mark name={me.name} />
        <div className="friend__text">
          <span>{me.name}</span>
          {me.bio && <p>{me.bio}</p>}
        </div>
        <FriendCode code={me.friendCode} onFail={() => setError(tx.copyFailed)} />
        {me.stats && <Stats stats={me.stats} />}
        <div className="friends__acts">
          {!me.suspension && (
            <>
              <button type="button" className="btn-ghost set__small" data-nav disabled={off} onClick={() => setOpen({ kind: "form" })}>{tx.edit}</button>
              <button
                type="button"
                className="btn-ghost set__small"
                data-nav
                disabled={off}
                onClick={() => run(async () => { const made = await hubInvite(); setTimeout(() => setSaid(tx.invited(made.code, formatDate(made.expiresAt)))); })}
              >
                {tx.invite}
              </button>
            </>
          )}
          <button type="button" className="btn-ghost set__small" data-nav onClick={() => setOpen({ kind: "account" })}>{tx.account.title}</button>
          <button type="button" className="btn-ghost set__small" data-nav onClick={() => run(openHubRules)}>{tx.rules}</button>
          {me.role !== "member" && !me.suspension && <button type="button" className="btn-ghost set__small" data-nav disabled={off} onClick={() => setOpen({ kind: "mod" })}>{tx.mod.open}</button>}
        </div>
      </div>
      {!me.suspension && (
        <>
          <Finder disabled={off} onAct={act} onOpen={(person) => setOpen({ kind: "person", person })} />
          {asking.length > 0 && (
            <section className="hub__tiles" aria-label={tx.requests}>
              <h3>{tx.requests}</h3>
              {asking.map((p) => (
                <PersonRow key={p.id} person={p} onOpen={() => setOpen({ kind: "person", person: p })}>
                  <button type="button" className="btn-ghost set__small is-primary" data-nav disabled={off} onClick={() => act(p, "accept")}>{tx.accept}</button>
                  <button type="button" className="btn-ghost set__small" data-nav disabled={off} onClick={() => act(p, "refuse")}>{tx.refuse}</button>
                </PersonRow>
              ))}
            </section>
          )}
          <section className="hub__tiles" aria-label={tx.friends}>
            <h3>{tx.friends}</h3>
            {friends.length === 0 && <p className="friends__note">{tx.noFriends}</p>}
            {friends.length > 0 && (
              <ul className="friends__list">
                {friends.map((p) => (
                  <li key={p.id}>
                    <button type="button" className="friend" data-nav onClick={() => setOpen({ kind: "person", person: p })}>
                      <Mark name={p.name} />
                      <span className="friend__text">
                        <span>{p.name}</span>
                        <small>{personLine(p)}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {friends.length > 0 && <FriendReviews games={games} canAct={!off} onGame={openGame} />}
          <MemberReviewList member={null} games={games} canAct={!off} onGame={openGame} />
          <MyGuides disabled={off} />
          {asked.length > 0 && (
            <section className="hub__tiles" aria-label={tx.askedList}>
              <h3>{tx.askedList}</h3>
              {asked.map((p) => (
                <PersonRow key={p.id} person={p} onOpen={() => setOpen({ kind: "person", person: p })}>
                  <button type="button" className="btn-ghost set__small" data-nav disabled={off} onClick={() => act(p, "remove")}>{tx.cancelAsk}</button>
                </PersonRow>
              ))}
            </section>
          )}
        </>
      )}
      {form}
      {open?.kind === "account" && (
        <AccountDialog
          blocked={people.blocked}
          disabled={off}
          onClose={() => setOpen(null)}
          onUnblock={(id) => run(() => hubFriend(id, "unblock"))}
          onKeySaved={markKey}
          onLeft={(next) => {
            markKey(false);
            onHub(next);
            setOpen(null);
          }}
        />
      )}
      {open?.kind === "mod" && <ModerationDialog onClose={() => setOpen(null)} />}
      {shown && (
        <PersonDialog
          person={shown}
          admin={me.role === "admin"}
          games={games}
          onGame={openGame}
          disabled={off}
          onClose={() => setOpen(null)}
          onAct={async (action) => {
            if ((await act(shown, action)) && action !== "ask") setOpen(null);
          }}
          onRole={(moderator) => run(() => hubSetModerator(shown.id, moderator)).then(() => setOpen(null))}
        />
      )}
    </>
  );
}

function Mark({ name }: { name: string }) {
  return <span className="friend__mark" aria-hidden="true">{[...name][0]?.toUpperCase()}</span>;
}

function FriendCode({ code, onFail }: { code: string; onFail: () => void }) {
  const [done, setDone] = useState(false);
  const tx = t.activity.hub;
  const text = friendCodeText(code);
  return (
    <span className="hub__code">
      {tx.code} <b>{text}</b>
      <button type="button" className="btn-ghost set__small" data-nav onClick={() => navigator.clipboard.writeText(text).then(() => setDone(true), onFail)} onBlur={() => setDone(false)}>
        {done ? tx.copied : tx.copy}
      </button>
    </span>
  );
}

function Stats({ stats }: { stats: HubStats }) {
  return (
    <dl className="hub__stats">
      {statTiles(stats).map((s) => (
        <div key={s.label}>
          <dt>{s.label}</dt>
          <dd>{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function TopGames({ top }: { top: HubTopGame[] }) {
  if (!top.length) return null;
  return (
    <>
      <h3>{t.activity.hub.top}</h3>
      <ol className="hub__top">
        {top.map((g) => (
          <li key={g.title}>
            <span>{g.title}</span>
            {g.minutes !== null && <b>{formatPlaytime(g.minutes)}</b>}
          </li>
        ))}
      </ol>
    </>
  );
}

function PersonRow({ person, onOpen, children }: { person: HubPerson; onOpen: () => void; children: ReactNode }) {
  return (
    <div className="hub__row">
      <Mark name={person.name} />
      <span className="friend__text">
        <span>{person.name}</span>
        {person.bio && <small>{person.bio}</small>}
      </span>
      {children}
      <button type="button" className="btn-ghost set__small" data-nav onClick={onOpen} aria-label={t.activity.hub.openLabel(person.name)}>{t.activity.hub.open}</button>
    </div>
  );
}

function Finder({ disabled, onAct, onOpen }: { disabled: boolean; onAct: (p: HubPerson, action: HubFriendAction) => Promise<boolean>; onOpen: (p: HubPerson) => void }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<HubPerson | null>(null);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const tx = t.activity.hub;

  const search = (e: FormEvent) => {
    e.preventDefault();
    if (busy || disabled || !query.trim()) return;
    setBusy(true);
    setMsg(null);
    setFound(null);
    hubFind(query)
      .then((p) => (p ? setFound(p) : setMsg({ text: tx.notFound, error: false })))
      .catch((err) => setMsg({ text: String(err), error: true }))
      .finally(() => setBusy(false));
  };
  const ask = async (p: HubPerson) => {
    if (await onAct(p, p.relation === "asking" ? "accept" : "ask")) {
      setFound(null);
      setQuery("");
      setMsg({ text: p.relation === "asking" ? tx.already : tx.asked, error: false });
    }
  };

  return (
    <section className="hub__tiles" aria-label={tx.find}>
      <form className="hub__find" onSubmit={search}>
        <label>
          <span>{tx.find}</span>
          <input className="inline-input" value={query} maxLength={40} placeholder={tx.findHint} onChange={(e) => setQuery(e.target.value)} spellCheck={false} autoComplete="off" />
        </label>
        <button type="submit" className="btn-ghost set__small" data-nav disabled={disabled || busy || !query.trim()}>{tx.search}</button>
      </form>
      <p className={msg ? `set__msg ${msg.error ? "is-error" : ""}` : "sr-only"} role="status">{msg?.text}</p>
      {found && (
        <PersonRow person={found} onOpen={() => onOpen(found)}>
          {found.relation === "none" && <button type="button" className="btn-ghost set__small is-primary" data-nav disabled={disabled} onClick={() => ask(found)}>{tx.ask}</button>}
          {found.relation === "asking" && <button type="button" className="btn-ghost set__small is-primary" data-nav disabled={disabled} onClick={() => ask(found)}>{tx.accept}</button>}
          {found.relation !== "none" && found.relation !== "asking" && <span className="friends__note">{found.relation === "self" ? tx.you : found.relation === "friend" ? tx.already : tx.asked}</span>}
        </PersonRow>
      )}
    </section>
  );
}

function Suspended({ me, busy, onAppeal }: { me: HubMe; busy: boolean; onAppeal: (text: string) => void }) {
  const [text, setText] = useState("");
  const tx = t.activity.hub;
  const suspension = me.suspension!;
  return (
    <form
      className="hub__panel is-warning"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onAppeal(text);
      }}
    >
      <h3>{tx.suspended(suspension.until === null ? null : formatDate(suspension.until))}</h3>
      {suspension.reason && <p>{tx.suspendedWhy(suspension.reason)}</p>}
      {suspension.appealed ? (
        <p>{tx.appealed}</p>
      ) : (
        <>
          <label className="pcard__name">
            <span>{tx.appealLabel}</span>
            <textarea className="inline-input hub__text" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} />
          </label>
          <button type="submit" className="btn-ghost set__small" data-nav disabled={busy || !text.trim()}>{tx.appeal}</button>
        </>
      )}
    </form>
  );
}

export function Sheet({ id, title, onClose, children }: { id: string; title: string; onClose: () => void; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const close = t.activity.hub.close;
  useDialog(root, onClose);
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
      <div className="report__box" ref={root} role="dialog" aria-modal="true" aria-labelledby={id}>
        <header className="report__head">
          <h2 id={id}>{title}</h2>
          <button type="button" className="btn-icon" aria-label={close} title={close} onClick={onClose}>
            <CloseIcon />
          </button>
        </header>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function ProfileForm({ me, onClose, onDone }: { me: HubMe | null; onClose: () => void; onDone: (hub: Hub, created: boolean) => void }) {
  const [profile, setProfile] = useState<HubProfile>(() => ({
    name: me?.name ?? "",
    bio: me?.bio ?? null,
    visibility: me?.visibility ?? "friends",
    shareTime: me?.shareTime ?? true,
    shareTop: me?.shareTop ?? true,
  }));
  const [needed, setNeeded] = useState(false);
  const [invite, setInvite] = useState("");
  const [oldEnough, setOldEnough] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tx = t.activity.hub.form;
  const set = (change: Partial<HubProfile>) => setProfile((p) => ({ ...p, ...change }));

  useEffect(() => {
    if (me) return;
    let alive = true;
    hubInviteNeeded()
      .then((yes) => alive && setNeeded(yes))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [me]);

  const ready = profile.name.trim().length >= 3 && (me !== null || (oldEnough && (!needed || invite.trim() !== "")));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setError(null);
    (me ? hubUpdateProfile(profile) : hubSignUp(profile, invite, oldEnough))
      .then((hub) => onDone(hub, !me))
      .catch((err) => {
        setError(String(err));
        setBusy(false);
      });
  };

  return (
    <Sheet id="hub-form" title={me ? tx.editTitle : tx.newTitle} onClose={onClose}>
      <form className="pcard" onSubmit={submit}>
        <label className="pcard__name">
          <span>{tx.name}</span>
          <input className="inline-input" value={profile.name} minLength={3} maxLength={20} onChange={(e) => set({ name: e.target.value })} spellCheck={false} autoComplete="off" />
        </label>
        {me && (
          <label className="pcard__name">
            <span>{tx.bio}</span>
            <textarea className="inline-input hub__text" value={profile.bio ?? ""} maxLength={160} onChange={(e) => set({ bio: e.target.value || null })} />
          </label>
        )}
        {!me && needed && (
          <label className="pcard__name">
            <span>{tx.invite}</span>
            <input className="inline-input" value={invite} maxLength={20} onChange={(e) => setInvite(e.target.value)} spellCheck={false} autoComplete="off" />
            <small>{tx.inviteHelp}</small>
          </label>
        )}
        <div className="pcard__options">
          <Switch label={tx.shareTime} detail={tx.shareTimeDetail} checked={profile.shareTime} onChange={(shareTime) => set({ shareTime })} />
          <Switch label={tx.shareTop} detail={tx.shareTopDetail} checked={profile.shareTop} onChange={(shareTop) => set({ shareTop })} />
          <Switch label={tx.everyone} detail={tx.everyoneDetail} checked={profile.visibility === "everyone"} onChange={(yes) => set({ visibility: yes ? "everyone" : "friends" })} />
          {!me && <Switch label={tx.age} detail={tx.ageDetail} checked={oldEnough} onChange={setOldEnough} />}
        </div>
        {!me && <p className="friends__note">{tx.sent}</p>}
        <div className="friends__acts">
          <button type="submit" className="btn-ghost set__small is-primary" disabled={busy || !ready}>{me ? tx.save : tx.submit}</button>
          {!me && <button type="button" className="btn-ghost set__small" onClick={() => openHubRules().catch((e) => setError(String(e)))}>{t.activity.hub.rules}</button>}
        </div>
      </form>
      <p className="set__msg is-error" role="alert">{error}</p>
    </Sheet>
  );
}

function PersonDialog({ person, admin, games, onGame, disabled, onClose, onAct, onRole }: { person: HubPerson; admin: boolean; games: readonly Game[]; onGame: (game: Game) => void; disabled: boolean; onClose: () => void; onAct: (action: HubFriendAction) => void; onRole: (moderator: boolean) => void }) {
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState<HubReason>("insult");
  const [detail, setDetail] = useState("");
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const tx = t.activity.hub;

  const send = (e: FormEvent) => {
    e.preventDefault();
    hubReport(person.id, reason, detail)
      .then(() => {
        setReporting(false);
        setMsg({ text: tx.reported, error: false });
      })
      .catch((err) => setMsg({ text: String(err), error: true }));
  };

  return (
    <Sheet id="hub-person" title={person.name} onClose={onClose}>
      <div className="pcard">
        {person.moderator && <p className="friends__note">{tx.moderator}</p>}
        {person.bio && <p>{person.bio}</p>}
        {person.stats ? (
          <>
            <Stats stats={person.stats} />
            <TopGames top={person.stats.top} />
          </>
        ) : (
          <p className="friends__note">{tx.noStats}</p>
        )}
        <MemberReviewList member={person.id} games={games} canAct={!disabled} onGame={(game) => { onClose(); onGame(game); }} />
        {reporting ? (
          <form className="pcard" onSubmit={send} aria-label={tx.reportTitle(person.name)}>
            <p>{tx.reportHelp}</p>
            <label className="pcard__name">
              <span>{tx.reasonLabel}</span>
              <select className="pick" value={reason} onChange={(e) => setReason(e.target.value as HubReason)}>
                {HUB_REASONS.map((r) => <option key={r} value={r}>{tx.reasons[r]}</option>)}
              </select>
            </label>
            <label className="pcard__name">
              <span>{tx.detail}</span>
              <textarea className="inline-input hub__text" value={detail} maxLength={300} onChange={(e) => setDetail(e.target.value)} />
            </label>
            <div className="friends__acts">
              <button type="submit" className="btn-ghost set__small is-primary" disabled={disabled}>{tx.send}</button>
              <button type="button" className="btn-ghost set__small" onClick={() => setReporting(false)}>{tx.cancel}</button>
            </div>
          </form>
        ) : (
          <div className="friends__acts">
            {person.relation === "none" && <button type="button" className="btn-ghost set__small is-primary" disabled={disabled} onClick={() => onAct("ask")}>{tx.ask}</button>}
            {person.relation === "asking" && <button type="button" className="btn-ghost set__small is-primary" disabled={disabled} onClick={() => onAct("accept")}>{tx.accept}</button>}
            {person.relation === "asked" && <button type="button" className="btn-ghost set__small" disabled={disabled} onClick={() => onAct("remove")}>{tx.cancelAsk}</button>}
            {person.relation === "friend" && <button type="button" className="btn-ghost set__small" disabled={disabled} onClick={() => onAct("remove")}>{tx.remove}</button>}
            {admin && <button type="button" className="btn-ghost set__small" disabled={disabled} onClick={() => onRole(!person.moderator)}>{person.moderator ? tx.mod.demote : tx.mod.promote}</button>}
            <button type="button" className="btn-ghost set__small" disabled={disabled} onClick={() => onAct("block")}>{tx.block}</button>
            <button type="button" className="btn-ghost set__small" disabled={disabled} onClick={() => setReporting(true)}>{tx.report}</button>
          </div>
        )}
      </div>
      <p className={`set__msg ${msg?.error ? "is-error" : ""}`} role="status">{msg?.text}</p>
    </Sheet>
  );
}

function AccountDialog({ blocked, disabled, onClose, onUnblock, onKeySaved, onLeft }: { blocked: { id: string; name: string }[]; disabled: boolean; onClose: () => void; onUnblock: (id: string) => void; onKeySaved: (saved: boolean) => void; onLeft: (hub: Hub) => void }) {
  const [asking, setAsking] = useState<"signOut" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const tx = t.activity.hub;

  const run = (task: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    task()
      .then((text) => text && setMsg({ text, error: false }))
      .catch((e) => setMsg({ text: String(e), error: true }))
      .finally(() => setBusy(false));
  };
  const saveKey = async () => {
    const file = await hubSaveKey();
    if (file) onKeySaved(true);
    return file && tx.key.saved(file);
  };
  const changeKey = async () => {
    await hubChangeKey();
    onKeySaved(false);
    return tx.key.changed;
  };
  const leave = async () => {
    onLeft(await (asking === "delete" ? hubDelete() : hubSignOut()));
    return null;
  };

  return (
    <Sheet id="hub-account" title={tx.account.title} onClose={onClose}>
      <div className="pcard">
        <h3>{tx.key.title}</h3>
        <p>{tx.key.body}</p>
        <div className="friends__acts">
          <button type="button" className="btn-ghost set__small is-primary" disabled={busy} onClick={() => run(saveKey)}>{tx.key.save}</button>
          <button type="button" className="btn-ghost set__small" disabled={busy || disabled} onClick={() => run(changeKey)}>{tx.key.change}</button>
        </div>
        {blocked.length > 0 && (
          <>
            <h3>{tx.blocked}</h3>
            <ul className="hub__top">
              {blocked.map((b) => (
                <li key={b.id}>
                  <span>{b.name}</span>
                  <button type="button" className="btn-ghost set__small" disabled={disabled} onClick={() => onUnblock(b.id)}>{tx.unblock}</button>
                </li>
              ))}
            </ul>
          </>
        )}
        {asking ? (
          <>
            <p role="alert">{asking === "delete" ? tx.account.deleteConfirm : tx.account.signOutConfirm}</p>
            <div className="friends__acts">
              <button type="button" className="btn-ghost btn-ghost--danger set__small" disabled={busy} onClick={() => run(leave)}>{asking === "delete" ? tx.account.confirmDelete : tx.account.confirmSignOut}</button>
              <button type="button" className="btn-ghost set__small" onClick={() => setAsking(null)}>{tx.cancel}</button>
            </div>
          </>
        ) : (
          <div className="friends__acts">
            <button type="button" className="btn-ghost set__small" disabled={busy || disabled} onClick={() => run(async () => { const file = await hubExport(); return file && tx.account.exported(file); })}>{tx.account.export}</button>
            <button type="button" className="btn-ghost set__small" onClick={() => setAsking("signOut")}>{tx.account.signOut}</button>
            <button type="button" className="btn-ghost btn-ghost--danger set__small" disabled={disabled} onClick={() => setAsking("delete")}>{tx.account.delete}</button>
          </div>
        )}
      </div>
      <p className={`set__msg ${msg?.error ? "is-error" : ""}`} role="status">{msg?.text}</p>
    </Sheet>
  );
}

const SUSPEND_DAYS = 7;
const REVIEW_DECISIONS: readonly ReviewDecision[] = ["keep", "spoiler", "remove"];
const DECISIONS: readonly HubModeration[] = ["keep", "clear", "rename", "suspend", "ban"];

function ModerationDialog({ onClose }: { onClose: () => void }) {
  const [queue, setQueue] = useState<HubQueue | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tx = t.activity.hub;
  const reasonName = (r: string) => (r in tx.reasons ? tx.reasons[r as keyof typeof tx.reasons] : tx.reasons.other);
  const guideReason = (r: string) => (r in tx.guides.reasons ? tx.guides.reasons[r as keyof typeof tx.guides.reasons] : reasonName(r));
  const actionName = (a: string) => (a in tx.mod.actions ? tx.mod.actions[a as keyof typeof tx.mod.actions] : a);

  const read = (task: Promise<HubQueue>) => {
    setBusy(true);
    setError(null);
    task
      .then(setQueue)
      .catch((e) => setError(String(e)))
      .finally(() => setBusy(false));
  };
  useEffect(() => read(hubQueue()), []);

  const act = (id: string, action: HubModeration) => read(hubModerate(id, action, reasons[id] ?? "", action === "suspend" ? SUSPEND_DAYS : null));

  return (
    <Sheet id="hub-mod" title={tx.mod.title} onClose={onClose}>
      {error && <p className="set__msg is-error" role="alert">{error}</p>}
      {queue?.reported.length === 0 && queue.guides.length === 0 && queue.reviews.length === 0 && <p className="friends__note">{tx.mod.empty}</p>}
      {queue?.reported.map((r) => (
        <section key={r.id} className="hub__panel" aria-label={r.name}>
          <h3>{r.name}</h3>
          <p className="friends__note">{[tx.mod.count(r.reports.length), r.earlier > 0 && tx.mod.earlier(r.earlier), r.hidden && tx.mod.hidden, r.suspended && tx.mod.suspended].filter(Boolean).join(" · ")}</p>
          {r.bio && <p>{r.bio}</p>}
          {r.top.length > 0 && <p className="friends__note">{r.top.map((g) => g.title).join(", ")}</p>}
          <ul className="hub__top">
            {r.reports.map((x, i) => (
              <li key={i}>
                <span>{[reasonName(x.reason), x.detail].filter(Boolean).join(" : ")}</span>
                <small>{formatDate(x.at)}</small>
              </li>
            ))}
          </ul>
          <label className="pcard__name">
            <span>{tx.mod.reason}</span>
            <input className="inline-input" value={reasons[r.id] ?? ""} maxLength={300} onChange={(e) => setReasons((all) => ({ ...all, [r.id]: e.target.value }))} />
          </label>
          <div className="friends__acts">
            {DECISIONS.map((a) => (
              <button key={a} type="button" className={`btn-ghost set__small ${a === "ban" ? "btn-ghost--danger" : ""}`} disabled={busy || (a !== "keep" && !reasons[r.id]?.trim())} onClick={() => act(r.id, a)}>{actionName(a)}</button>
            ))}
            {r.suspended && <button type="button" className="btn-ghost set__small" disabled={busy} onClick={() => act(r.id, "lift")}>{tx.mod.actions.lift}</button>}
          </div>
        </section>
      ))}
      {queue?.guides.map((g) => (
        <section key={g.id} className="hub__panel" aria-label={g.title}>
          <h3>{g.title}</h3>
          <p className="friends__note">{[g.game, g.achievement, tx.guides.by(g.author), tx.mod.count(g.reports.length), g.hidden && tx.mod.hidden].filter(Boolean).join(" · ")}</p>
          <p className="pguide__body">{g.body}</p>
          <ul className="hub__top">
            {g.reports.map((x, i) => (
              <li key={i}>
                <span>{[guideReason(x.reason), x.detail].filter(Boolean).join(" : ")}</span>
                <small>{formatDate(x.at)}</small>
              </li>
            ))}
          </ul>
          <label className="pcard__name">
            <span>{tx.mod.reason}</span>
            <input className="inline-input" value={reasons[g.id] ?? ""} maxLength={300} onChange={(e) => setReasons((all) => ({ ...all, [g.id]: e.target.value }))} />
          </label>
          <div className="friends__acts">
            <button type="button" className="btn-ghost set__small" disabled={busy} onClick={() => read(hubModerateGuide(g.id, false, reasons[g.id] ?? ""))}>{tx.guides.keep}</button>
            <button type="button" className="btn-ghost btn-ghost--danger set__small" disabled={busy || !reasons[g.id]?.trim()} onClick={() => read(hubModerateGuide(g.id, true, reasons[g.id] ?? ""))}>{tx.guides.take}</button>
          </div>
        </section>
      ))}
      {queue?.reviews.map((r) => (
        <section key={r.id} className="hub__panel" aria-label={r.game}>
          <h3>{r.game}</h3>
          <p className="friends__note">{[tx.guides.by(r.author), tx.mod.count(r.reports.length), r.hidden && tx.mod.hidden].filter(Boolean).join(" · ")}</p>
          {r.body && <p className="preview__body">{r.body}</p>}
          {r.spoiler && <p className="preview__body">{`${t.review.players.spoiler} : ${r.spoiler}`}</p>}
          <ul className="hub__top">
            {r.reports.map((x, i) => (
              <li key={i}>
                <span>{[x.reason in t.review.players.reasons ? t.review.players.reasons[x.reason as keyof typeof t.review.players.reasons] : reasonName(x.reason), x.detail].filter(Boolean).join(" : ")}</span>
                <small>{formatDate(x.at)}</small>
              </li>
            ))}
          </ul>
          <label className="pcard__name">
            <span>{tx.mod.reason}</span>
            <input className="inline-input" value={reasons[r.id] ?? ""} maxLength={300} onChange={(e) => setReasons((all) => ({ ...all, [r.id]: e.target.value }))} />
          </label>
          <div className="friends__acts">
            {REVIEW_DECISIONS.map((d) => (
              <button key={d} type="button" className={`btn-ghost set__small ${d === "remove" ? "btn-ghost--danger" : ""}`} disabled={busy || (d === "remove" && !reasons[r.id]?.trim())} onClick={() => read(hubModerateReview(r.id, d, reasons[r.id] ?? ""))}>{t.review.players.mod[d]}</button>
            ))}
          </div>
        </section>
      ))}
      {queue && queue.log.length > 0 && (
        <section className="pcard" aria-label={tx.mod.log}>
          <h3>{tx.mod.log}</h3>
          <ul className="hub__top">
            {queue.log.map((d, i) => (
              <li key={i}>
                <span>
                  {d.target ?? tx.mod.gone} : {actionName(d.action)}
                  <br />
                  <small className="friends__note">{[d.guide ?? d.review, tx.mod.by(d.moderator, formatDate(d.at)), d.reason].filter(Boolean).join(" · ")}</small>
                </span>
                {d.suspended && (d.action === "suspend" || d.action === "ban") && <button type="button" className="btn-ghost set__small" disabled={busy} onClick={() => act(d.targetId, "lift")}>{tx.mod.actions.lift}</button>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </Sheet>
  );
}
