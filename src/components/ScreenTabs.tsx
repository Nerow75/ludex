import type { SectionContext } from "../lib/sections";

interface Props {
  screens: SectionContext["screens"];
  titleId: string;
  title: string;
  count?: number;
}

export function ScreenTabs({ screens, titleId, title, count }: Props) {
  const heading = (
    <>
      {title}
      {count !== undefined && <span><span className="sr-only">, </span>{count}</span>}
    </>
  );
  if (!screens) return <h2 id={titleId}>{heading}</h2>;
  return (
    <div className="screens" role="group" aria-label={screens.label}>
      {screens.list.map((screen) =>
        screen.id === screens.active ? (
          <h2 key={screen.id} id={titleId}>
            <button type="button" className="screens__tab" data-nav data-screen={screen.id} aria-current="page">{heading}</button>
          </h2>
        ) : (
          <button key={screen.id} type="button" className="screens__tab" data-nav data-screen={screen.id} onClick={() => screens.onSelect(screen.id)}>
            {screen.label}
          </button>
        ),
      )}
    </div>
  );
}
