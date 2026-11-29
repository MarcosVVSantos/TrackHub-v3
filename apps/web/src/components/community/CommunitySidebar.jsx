import { useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../../api/client";
import { Avatar } from "../ui/Avatar";
import Flyer from "../events/Flyer";
import { eventTypeOf } from "../../lib/events";
import { shortDate } from "../../lib/community";

function FollowButton({ person }) {
  const [following, setFollowing] = useState(false);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    try {
      await apiRequest(`/follows/${person.id}`, { method: following ? "DELETE" : "POST" });
      setFollowing(!following);
    } catch {
      // Mantém o estado anterior; o botão continua disponível para tentar de novo.
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      aria-pressed={following}
      disabled={busy}
      onClick={toggle}
      className={`min-h-[36px] flex-none rounded-[10px] border px-3 text-[13px] font-semibold transition ${following ? "border-th-line2 text-th-text2" : "border-white bg-white text-th-bg hover:bg-th-text2"}`}
    >
      {following ? "Seguindo" : "Seguir"}
    </button>
  );
}

// Coluna da direita: em alta, chamadas abertas e quem seguir.
export default function CommunitySidebar({ data, onTag }) {
  if (!data) return null;
  const { trending, openCalls, whoToFollow } = data;
  return (
    <aside aria-label="Destaques da Comunidade" className="hidden w-[300px] flex-none flex-col gap-4 xl:flex">
      {trending.length > 0 && (
        <section aria-labelledby="alta" className="card flex flex-col gap-3 p-[18px]">
          <h2 id="alta" className="text-[15px] font-semibold">
            Em alta esta semana
          </h2>
          <ul className="flex flex-col gap-2.5">
            {trending.map((item) => (
              <li key={item.tag} className="flex items-center justify-between gap-3 text-sm">
                <button type="button" onClick={() => onTag(item.tag)} className="truncate font-semibold text-th-text hover:underline">
                  #{item.tag}
                </button>
                <span className="flex-none text-th-muted">
                  {item.count} {item.count === 1 ? "publicação" : "publicações"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {openCalls.length > 0 && (
        <section aria-labelledby="chamadas" className="card flex flex-col gap-3 p-[18px]">
          <h2 id="chamadas" className="text-[15px] font-semibold">
            Chamadas abertas
          </h2>
          {openCalls.map((call) => (
            <Link key={call.slug} to={`/e/${call.slug}`} className="flex items-center gap-3 text-th-text no-underline hover:text-th-text">
              <Flyer event={{ name: call.name, coverUrl: call.coverUrl, type: call.type }} className="h-[54px] w-11 flex-none rounded-lg" titleClass="text-[8px]" showKind={false} />
              <span className="flex min-w-0 flex-col gap-0.5">
                <b className="truncate text-sm">{call.name}</b>
                <span className="text-xs text-th-muted">
                  {eventTypeOf(call.type).label} · {call.callDeadline ? `inscrições até ${shortDate(call.callDeadline)}` : "inscrições abertas"}
                </span>
              </span>
            </Link>
          ))}
        </section>
      )}

      {whoToFollow.length > 0 && (
        <section aria-labelledby="seguir" className="card flex flex-col gap-3 p-[18px]">
          <h2 id="seguir" className="text-[15px] font-semibold">
            Quem seguir
          </h2>
          {whoToFollow.map((person) => (
            <div key={person.id} className="flex items-center gap-2.5">
              <Link to={`/profile/${person.username}`} aria-hidden="true" tabIndex={-1}>
                <Avatar user={person} />
              </Link>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Link to={`/profile/${person.username}`} className="truncate text-sm font-bold text-th-text no-underline hover:text-th-text hover:underline">
                  {person.name}
                </Link>
                <span className="truncate text-xs text-th-muted">{[person.role, person.city].filter(Boolean).join(" · ") || `@${person.username}`}</span>
              </span>
              <FollowButton person={person} />
            </div>
          ))}
        </section>
      )}
    </aside>
  );
}
