const crypto = require("crypto");
const prisma = require("../lib/prisma");
const config = require("../config");
const logger = require("../utils/logger");
const { createNotification } = require("./notificationService");
const { getProjectRole, httpError } = require("./accessService");
const { resolveFileUrl } = require("./storageService");
const { getPublicTrackAudioUrl } = require("./trackSyncService");
const { isCallOpen } = require("./applicationService");
const { listSuggestions } = require("./userService");
const { PUBLIC_USER_SELECT } = require("../utils/publicUser");
const { createPostSchema, updatePostSchema, listQuerySchema, extractHashtags } = require("../utils/communityInput");

// Comunidade: publicações tipadas (faixa, parceria, evento, playlist, marco, imagem, texto),
// ordenadas por "Relevantes" ou "Mais recentes", com link público /p/<shortId>.

const PAGE_SIZE = 20;
const RELEVANT_WINDOW_DAYS = 14;
const RELEVANT_CANDIDATES = 400;
const ROLE_PRIORITY = { viewer: 1, editor: 2, owner: 3 };

const AUTHOR_SELECT = { ...PUBLIC_USER_SELECT, role: true, city: true };

const TRACK_SELECT_INLINE = {
  id: true,
  title: true,
  isPublic: true,
  coverUrl: true,
  project: { select: { tags: true, bpm: true, files: { where: { type: { startsWith: "audio/" } }, orderBy: { createdAt: "desc" }, take: 1, select: { durationSec: true, peaks: true } } } },
};

const POST_INCLUDE = (viewerId) => ({
  author: { select: AUTHOR_SELECT },
  project: {
    select: {
      id: true,
      name: true,
      kind: true,
      status: true,
      tags: true,
      bpm: true,
      coverUrl: true,
      isPublic: true,
      ownerId: true,
      archivedAt: true,
      createdAt: true,
      updatedAt: true,
      eventInfo: {
        select: { slug: true, type: true, startsAt: true, endsAt: true, venueName: true, published: true, callOpen: true, callDeadline: true },
      },
    },
  },
  track: { select: TRACK_SELECT_INLINE },
  file: {
    select: {
      id: true,
      name: true,
      durationSec: true,
      peaks: true,
      projectId: true,
      versions: { select: { version: true }, take: 1 },
      project: { select: { name: true, tags: true, bpm: true, archivedAt: true } },
    },
  },
  playlist: { select: { id: true, name: true, isPublic: true, coverUrl: true, _count: { select: { tracks: true } } } },
  repostOf: {
    select: { id: true, shortId: true, kind: true, content: true, createdAt: true, author: { select: PUBLIC_USER_SELECT } },
  },
  comments: {
    orderBy: { createdAt: "desc" },
    take: 2,
    select: { id: true, content: true, createdAt: true, user: { select: AUTHOR_SELECT } },
  },
  ...(viewerId
    ? {
        likes: { where: { userId: viewerId }, select: { id: true } },
        saves: { where: { userId: viewerId }, select: { id: true } },
        interests: { where: { userId: viewerId }, select: { id: true } },
      }
    : {}),
  _count: { select: { likes: true, comments: true, saves: true } },
});

async function notifySafe(payload) {
  try {
    await createNotification(payload);
  } catch (error) {
    logger.warn("community_notification_failed", { type: payload.type, error: error.message });
  }
}

function newShortId() {
  // 8 caracteres de a-z e 0-9: difícil de adivinhar e curto para colar no WhatsApp.
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(8);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

async function uniqueShortId() {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = newShortId();
    const taken = await prisma.socialPost.findUnique({ where: { shortId: candidate }, select: { id: true } });
    if (!taken) return candidate;
  }
  throw httpError(500, "Não foi possível gerar o link da publicação");
}

const lower = (value) => String(value || "").trim().toLowerCase();
// "Itapevi – SP" -> "itapevi": compara só o nome da cidade.
const cityKey = (value) => lower(String(value || "").split(/[–\-,/]/)[0]);
const genresOf = (post) =>
  [...(Array.isArray(post.project?.tags) ? post.project.tags : []), ...(Array.isArray(post.file?.project?.tags) ? post.file.project.tags : []), ...(Array.isArray(post.track?.project?.tags) ? post.track.project.tags : []), ...(Array.isArray(post.hashtags) ? post.hashtags : [])].map(lower);

// ---------- Apresentação ----------

// Versão de áudio só toca enquanto o autor ainda edita o projeto e o projeto não foi arquivado.
async function audioAllowed(post) {
  if (post.file) {
    if (post.file.project?.archivedAt) return false;
    const { role } = await getProjectRole(post.authorId, post.file.projectId);
    return Boolean(role) && ROLE_PRIORITY[role] >= ROLE_PRIORITY.editor;
  }
  if (post.track) return Boolean(post.track.isPublic);
  return false;
}

function audioInfo(post) {
  if (post.file) {
    const version = post.file.versions?.[0]?.version;
    return {
      title: `${post.file.project?.name || post.file.name}${version ? ` · ${version}` : ""}`,
      genre: post.file.project?.tags?.[0] || null,
      bpm: post.file.project?.bpm || null,
      durationSec: post.file.durationSec || null,
      peaks: Array.isArray(post.file.peaks) ? post.file.peaks : null,
    };
  }
  const file = post.track.project?.files?.[0];
  return {
    title: post.track.title,
    genre: post.track.project?.tags?.[0] || null,
    bpm: post.track.project?.bpm || null,
    durationSec: file?.durationSec || null,
    peaks: Array.isArray(file?.peaks) ? file.peaks : null,
  };
}

async function milestoneInfo(project) {
  const [versions, partners] = await Promise.all([
    prisma.fileAsset.count({ where: { projectId: project.id, type: { startsWith: "audio/" } } }),
    prisma.projectMember.count({ where: { projectId: project.id, status: "accepted", role: { not: "owner" } } }),
  ]);
  const finished = await prisma.projectStatusLog.findFirst({
    where: { projectId: project.id, toStatus: "finished" },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  const end = finished?.createdAt || project.updatedAt;
  const days = Math.max(1, Math.round((new Date(end) - new Date(project.createdAt)) / 86400000));
  return { projectName: project.name, versions, partners, days };
}

const TRACK_SELECT = {
  id: true,
  title: true,
  isPublic: true,
  coverUrl: true,
  project: { select: { tags: true, bpm: true, files: { where: { type: { startsWith: "audio/" } }, orderBy: { createdAt: "desc" }, take: 1, select: { durationSec: true, peaks: true } } } },
};

// Posts automáticos antigos ("Projeto publicado") citam só o projeto: usa a faixa pública dele.
async function withProjectTrack(post) {
  if (post.kind !== "track" || post.file || post.track || !post.projectId) return post;
  const track = await prisma.track.findFirst({ where: { projectId: post.projectId, isPublic: true }, select: TRACK_SELECT, orderBy: { createdAt: "asc" } });
  return track ? { ...post, track } : post;
}

async function present(rawPost, viewerId) {
  const post = await withProjectTrack(rawPost);
  const out = {
    id: post.id,
    shortId: post.shortId,
    kind: post.kind,
    content: post.content,
    createdAt: post.createdAt,
    author: post.author,
    isMine: Boolean(viewerId) && post.authorId === viewerId,
    feedback: post.feedback,
    collabTitle: post.collabTitle,
    collabTags: Array.isArray(post.collabTags) ? post.collabTags : [],
    imageUrl: post.imageUrl,
    publicLink: post.publicLink,
    counts: { likes: post._count.likes, comments: post._count.comments, saves: post._count.saves, shares: post.shareCount },
    liked: Boolean(post.likes?.length),
    saved: Boolean(post.saves?.length),
    interested: Boolean(post.interests?.length),
    thread: (post.comments || []).slice().reverse(),
    audio: null,
    event: null,
    playlist: null,
    milestone: null,
    repostOf: post.repostOf ? { ...post.repostOf, content: post.repostOf.content.slice(0, 280) } : null,
  };

  if (post.kind === "track" && (post.file || post.track) && (await audioAllowed(post))) {
    out.audio = audioInfo(post);
  }
  const info = post.project?.eventInfo;
  if (post.kind === "event" && post.project?.kind === "event" && info?.published && !post.project.archivedAt) {
    out.event = {
      name: post.project.name,
      coverUrl: post.project.coverUrl,
      slug: info.slug,
      type: info.type,
      startsAt: info.startsAt,
      venueName: info.venueName,
      callOpenNow: isCallOpen(info),
      callDeadline: info.callDeadline,
    };
  }
  if (post.kind === "playlist" && post.playlist?.isPublic) {
    out.playlist = { id: post.playlist.id, name: post.playlist.name, coverUrl: post.playlist.coverUrl, trackCount: post.playlist._count.tracks };
  }
  if (post.kind === "milestone" && post.project && !post.project.archivedAt) {
    out.milestone = await milestoneInfo(post.project);
  }
  return out;
}

// ---------- Relevância ----------

// Mesma conta do canvas: conversa (comentários e compartilhamentos) pesa mais que curtida;
// quem você segue, seus gêneros e sua cidade dão um empurrão; tudo perde força com o tempo.
function scorePost(post, ctx, now = Date.now()) {
  const engagement = post._count.likes + 3 * post._count.comments + 4 * post.shareCount + 2 * post._count.saves;
  const follow = ctx.following.has(post.authorId);
  const genre = ctx.genres.size > 0 && genresOf(post).some((g) => ctx.genres.has(g));
  const near = Boolean(ctx.city) && (cityKey(post.author?.city) === ctx.city || lower(post.project?.eventInfo?.venueName).includes(ctx.city));
  const boost = (follow ? 1.5 : 1) * (genre ? 1.3 : 1) * (near ? 1.3 : 1);
  const hours = (now - new Date(post.createdAt).getTime()) / 3600000;
  // +1 para um post novo, sem interação, não ficar com nota zero.
  return ((engagement + 1) * boost) / Math.pow(hours + 2, 1.3);
}

function reasonOf(post, ctx) {
  const near = Boolean(ctx.city) && (cityKey(post.author?.city) === ctx.city || lower(post.project?.eventInfo?.venueName).includes(ctx.city));
  const cityLabel = ctx.cityLabel || "sua cidade";
  if (post.kind === "collab" && near) return { label: "Pedido de parceria perto de você", icon: "pin" };
  if (post.kind === "event" && near) return { label: `Evento perto de você · ${cityLabel}`, icon: "pin" };
  if (post.shareCount + post._count.comments > 40) return { label: "Em alta esta semana", icon: "trend" };
  if (ctx.following.has(post.authorId)) return { label: "De quem você segue", icon: "check" };
  const genre = genresOf(post).find((g) => ctx.genres.has(g));
  if (genre) return { label: `Combina com o ${ctx.genreLabels.get(genre) || genre} dos seus projetos`, icon: "music" };
  return { label: "Gerando conversa", icon: "chat" };
}

async function viewerContext(userId) {
  const [me, follows, projects] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { city: true, genres: true } }),
    prisma.follow.findMany({ where: { followerId: userId }, select: { followingId: true } }),
    prisma.project.findMany({ where: { ownerId: userId, archivedAt: null, kind: "track" }, select: { tags: true }, take: 50 }),
  ]);
  const genreLabels = new Map();
  for (const genre of [...(Array.isArray(me?.genres) ? me.genres : []), ...projects.flatMap((p) => (Array.isArray(p.tags) ? p.tags : []))]) {
    if (typeof genre === "string" && genre.trim()) genreLabels.set(lower(genre), genre.trim());
  }
  // Cidade do perfil, ex.: "Itapevi – SP" -> "itapevi".
  const cityLabel = (me?.city || "").split(/[–\-,/]/)[0].trim();
  return {
    city: cityKey(cityLabel),
    cityLabel,
    following: new Set(follows.map((f) => f.followingId)),
    genres: new Set(genreLabels.keys()),
    genreLabels,
  };
}

const KIND_FILTER = {
  all: undefined,
  tracks: { in: ["track", "milestone"] },
  collab: "collab",
  events: "event",
  playlists: "playlist",
};

async function listCommunity(userId, query = {}) {
  const { sort, kind, tag, page, before } = listQuerySchema.parse(query);
  const where = {
    ...(KIND_FILTER[kind] ? { kind: KIND_FILTER[kind] } : {}),
    ...(tag ? { hashtags: { array_contains: [tag] } } : {}),
  };

  if (sort === "rec") {
    const posts = await prisma.socialPost.findMany({
      where: { ...where, ...(before ? { createdAt: { lt: new Date(before) } } : {}) },
      include: POST_INCLUDE(userId),
      orderBy: { createdAt: "desc" },
      take: PAGE_SIZE + 1,
    });
    const items = await Promise.all(posts.slice(0, PAGE_SIZE).map((post) => present(post, userId)));
    return { items, nextBefore: posts.length > PAGE_SIZE ? posts[PAGE_SIZE - 1].createdAt : null };
  }

  const since = new Date(Date.now() - RELEVANT_WINDOW_DAYS * 86400000);
  const [ctx, candidates] = await Promise.all([
    viewerContext(userId),
    prisma.socialPost.findMany({
      where: { ...where, createdAt: { gte: since } },
      include: POST_INCLUDE(userId),
      orderBy: { createdAt: "desc" },
      take: RELEVANT_CANDIDATES,
    }),
  ]);
  const now = Date.now();
  const ranked = candidates
    .map((post) => ({ post, score: scorePost(post, ctx, now) }))
    .sort((a, b) => b.score - a.score);
  const slice = ranked.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const items = await Promise.all(
    slice.map(async ({ post }) => ({ ...(await present(post, userId)), reason: reasonOf(post, ctx) }))
  );
  return { items, nextPage: ranked.length > (page + 1) * PAGE_SIZE ? page + 1 : null };
}

async function countNew(userId, since) {
  const date = new Date(since);
  if (Number.isNaN(date.getTime())) return { count: 0 };
  const count = await prisma.socialPost.count({ where: { createdAt: { gt: date }, authorId: { not: userId } } });
  return { count };
}

// ---------- Lateral ----------

async function sidebar(userId) {
  const weekAgo = new Date(Date.now() - 7 * 86400000);
  const [recent, calls, suggestions] = await Promise.all([
    prisma.socialPost.findMany({ where: { createdAt: { gte: weekAgo } }, select: { hashtags: true }, take: 2000, orderBy: { createdAt: "desc" } }),
    prisma.eventInfo.findMany({
      where: {
        published: true,
        callOpen: true,
        startsAt: { gt: new Date() },
        OR: [{ callDeadline: null }, { callDeadline: { gt: new Date() } }],
        project: { archivedAt: null, kind: "event" },
      },
      select: { slug: true, type: true, callDeadline: true, project: { select: { name: true, coverUrl: true } } },
      orderBy: [{ callDeadline: { sort: "asc", nulls: "last" } }, { startsAt: "asc" }],
      take: 3,
    }),
    listSuggestions(userId, 8).catch(() => []),
  ]);

  const counts = new Map();
  for (const post of recent) for (const tag of Array.isArray(post.hashtags) ? post.hashtags : []) counts.set(tag, (counts.get(tag) || 0) + 1);
  const trending = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([tag, count]) => ({ tag, count }));

  return {
    trending,
    openCalls: calls.map((call) => ({ slug: call.slug, type: call.type, callDeadline: call.callDeadline, name: call.project.name, coverUrl: call.project.coverUrl })),
    whoToFollow: suggestions
      .filter((person) => !person.isFollowing)
      .slice(0, 3)
      .map((person) => ({ id: person.id, name: person.name, username: person.username, avatarUrl: person.avatarUrl, role: person.role, city: person.city })),
  };
}

// O que a pessoa pode anexar no compositor: versões de áudio dos projetos em que edita,
// faixas públicas, playlists públicas, eventos publicados e faixas finalizadas (marco).
async function shareables(userId) {
  const editable = await prisma.project.findMany({
    where: {
      archivedAt: null,
      OR: [{ ownerId: userId }, { members: { some: { userId, status: "accepted", role: { in: ["owner", "editor"] } } } }],
    },
    select: {
      id: true,
      name: true,
      kind: true,
      status: true,
      ownerId: true,
      tags: true,
      eventInfo: { select: { published: true, startsAt: true } },
      files: {
        where: { type: { startsWith: "audio/" } },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, name: true, durationSec: true, createdAt: true, versions: { select: { version: true }, take: 1 } },
      },
    },
    orderBy: { updatedAt: "desc" },
    take: 30,
  });
  const playlists = await prisma.playlist.findMany({
    where: { creatorId: userId, isPublic: true },
    select: { id: true, name: true, _count: { select: { tracks: true } } },
    orderBy: { updatedAt: "desc" },
    take: 20,
  });

  return {
    versions: editable
      .filter((p) => p.kind === "track")
      .flatMap((p) =>
        p.files.map((file) => ({ fileId: file.id, project: p.name, version: file.versions?.[0]?.version || null, durationSec: file.durationSec, createdAt: file.createdAt }))
      ),
    events: editable
      .filter((p) => p.kind === "event" && p.eventInfo?.published)
      .map((p) => ({ projectId: p.id, name: p.name, startsAt: p.eventInfo.startsAt })),
    milestones: editable.filter((p) => p.kind === "track" && p.status === "finished" && p.ownerId === userId).map((p) => ({ projectId: p.id, name: p.name })),
    playlists: playlists.map((p) => ({ playlistId: p.id, name: p.name, trackCount: p._count.tracks })),
  };
}

// ---------- Criar, editar, apagar ----------

async function assertAttachment(userId, data) {
  if (data.kind === "track" && data.fileId) {
    const file = await prisma.fileAsset.findUnique({
      where: { id: data.fileId },
      select: { type: true, projectId: true, project: { select: { kind: true, archivedAt: true } } },
    });
    if (!file || !file.type.startsWith("audio/") || file.project.archivedAt || file.project.kind !== "track") throw httpError(404, "Versão não encontrada");
    const { role } = await getProjectRole(userId, file.projectId);
    if (!role || ROLE_PRIORITY[role] < ROLE_PRIORITY.editor) throw httpError(404, "Versão não encontrada");
  }
  if (data.kind === "track" && data.trackId && !data.fileId) {
    const track = await prisma.track.findFirst({ where: { id: data.trackId, isPublic: true, project: { ownerId: userId } }, select: { id: true } });
    if (!track) throw httpError(404, "Faixa não encontrada");
  }
  if (data.kind === "event") {
    const project = await prisma.project.findUnique({ where: { id: data.projectId }, select: { kind: true, archivedAt: true, eventInfo: { select: { published: true } } } });
    if (!project || project.kind !== "event" || project.archivedAt) throw httpError(404, "Evento não encontrado");
    const { role } = await getProjectRole(userId, data.projectId);
    if (!role || ROLE_PRIORITY[role] < ROLE_PRIORITY.editor) throw httpError(404, "Evento não encontrado");
    if (!project.eventInfo?.published) throw httpError(400, "Publique a página do evento antes de divulgar na Comunidade");
  }
  if (data.kind === "milestone") {
    const project = await prisma.project.findUnique({ where: { id: data.projectId }, select: { kind: true, status: true, ownerId: true, archivedAt: true } });
    if (!project || project.ownerId !== userId || project.kind !== "track" || project.archivedAt) throw httpError(404, "Projeto não encontrado");
    if (project.status !== "finished") throw httpError(400, "Só faixas finalizadas viram marco");
  }
  if (data.kind === "playlist") {
    const playlist = await prisma.playlist.findUnique({ where: { id: data.playlistId }, select: { creatorId: true, isPublic: true } });
    if (!playlist || playlist.creatorId !== userId || !playlist.isPublic) throw httpError(404, "Playlist não encontrada");
  }
}

async function createPost(userId, body) {
  const data = createPostSchema.parse(body || {});
  await assertAttachment(userId, data);

  let repostOf = null;
  if (data.repostOfId) {
    repostOf = await prisma.socialPost.findUnique({ where: { id: data.repostOfId }, select: { id: true, authorId: true } });
    if (!repostOf) throw httpError(404, "Publicação não encontrada");
  }

  // Só guarda os campos do tipo escolhido: nada de um "evento" com fileId de outra pessoa pendurado.
  const fields = {
    track: { fileId: data.fileId || null, trackId: data.fileId ? null : data.trackId || null, feedback: Boolean(data.feedback) },
    collab: { collabTitle: data.collabTitle, collabTags: data.collabTags || [] },
    event: { projectId: data.projectId },
    milestone: { projectId: data.projectId },
    playlist: { playlistId: data.playlistId },
    image: { imageUrl: data.imageUrl },
    text: {},
  }[data.kind];

  const post = await prisma.socialPost.create({
    data: {
      kind: data.kind,
      authorId: userId,
      content: data.content,
      shortId: await uniqueShortId(),
      hashtags: extractHashtags(`${data.content} ${(data.collabTags || []).map((t) => `#${t.replace(/\s+/g, "")}`).join(" ")}`),
      repostOfId: repostOf?.id || null,
      ...fields,
    },
    include: POST_INCLUDE(userId),
  });

  if (repostOf) {
    await notifySafe({
      userId: repostOf.authorId,
      actorId: userId,
      type: "social_repost",
      message: "Repostaram sua publicação com um comentário",
      link: `/p/${post.shortId}`,
    });
  }

  return present(post, userId);
}

async function findOwnPost(userId, postId) {
  const post = await prisma.socialPost.findUnique({ where: { id: postId }, select: { id: true, authorId: true } });
  if (!post) throw httpError(404, "Publicação não encontrada");
  if (post.authorId !== userId) throw httpError(403, "Só quem publicou pode fazer isso");
  return post;
}

async function updatePost(userId, postId, body) {
  const data = updatePostSchema.parse(body || {});
  await findOwnPost(userId, postId);
  return prisma.socialPost.update({ where: { id: postId }, data: { publicLink: data.publicLink }, select: { id: true, publicLink: true } });
}

async function deletePost(userId, postId) {
  await findOwnPost(userId, postId);
  // Curtidas, salvos e comentários não têm cascata no banco antigo: apaga junto, numa transação.
  await prisma.$transaction([
    prisma.socialPostLike.deleteMany({ where: { postId } }),
    prisma.socialPostSave.deleteMany({ where: { postId } }),
    prisma.socialPostComment.deleteMany({ where: { postId } }),
    prisma.socialPost.delete({ where: { id: postId } }),
  ]);
  return { ok: true };
}

async function sharePost(postId) {
  const post = await prisma.socialPost.findUnique({ where: { id: postId }, select: { id: true } });
  if (!post) throw httpError(404, "Publicação não encontrada");
  const updated = await prisma.socialPost.update({ where: { id: postId }, data: { shareCount: { increment: 1 } }, select: { shareCount: true } });
  return updated;
}

async function interest(userId, postId) {
  const post = await prisma.socialPost.findUnique({ where: { id: postId }, select: { id: true, kind: true, authorId: true, shortId: true, collabTitle: true } });
  if (!post || post.kind !== "collab") throw httpError(404, "Pedido de parceria não encontrado");
  if (post.authorId === userId) throw httpError(400, "Esse pedido é seu");
  const existing = await prisma.socialPostInterest.findUnique({ where: { postId_userId: { postId, userId } } });
  if (existing) return { interested: true };
  await prisma.socialPostInterest.create({ data: { postId, userId } });
  const actor = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, username: true } });
  await notifySafe({
    userId: post.authorId,
    actorId: userId,
    type: "collab_interest",
    message: `${actor?.name || "Alguém"} quer participar de “${post.collabTitle}”`,
    link: `/profile/${actor?.username || userId}`,
  });
  return { interested: true };
}

// ---------- Página pública e áudio ----------

async function findByShortId(shortId) {
  if (typeof shortId !== "string" || !/^[a-z0-9]{6,12}$/.test(shortId)) throw httpError(404, "Publicação não encontrada");
  return prisma.socialPost.findUnique({ where: { shortId }, select: { id: true, publicLink: true, authorId: true } });
}

async function getPublicPost(shortId, viewerId) {
  const found = await findByShortId(shortId);
  if (!found) throw httpError(404, "Publicação não encontrada");
  // Link "só para quem tem conta": sem login, responde como se não existisse... mas avisando.
  if (!found.publicLink && !viewerId) {
    const error = httpError(403, "Só quem tem conta no TrackHub consegue abrir esta publicação");
    error.code = "LOGIN_REQUIRED";
    throw error;
  }

  const post = await prisma.socialPost.findUnique({ where: { id: found.id }, include: POST_INCLUDE(viewerId) });
  const presented = await present(post, viewerId);

  // Sem login: só os 2 primeiros comentários. Com login: todos.
  const comments = await prisma.socialPostComment.findMany({
    where: { postId: post.id },
    orderBy: { createdAt: "asc" },
    take: viewerId ? 200 : 2,
    select: { id: true, content: true, createdAt: true, user: { select: AUTHOR_SELECT } },
  });

  const more = await prisma.socialPost.findMany({
    where: { authorId: post.authorId, id: { not: post.id }, publicLink: true },
    orderBy: { createdAt: "desc" },
    take: 3,
    select: { shortId: true, kind: true, content: true, collabTitle: true, createdAt: true },
  });

  return { ...presented, thread: comments, moreFromAuthor: more };
}

async function getPostAudioUrl(shortId, viewerId) {
  const found = await findByShortId(shortId);
  if (!found || (!found.publicLink && !viewerId)) throw httpError(404, "Áudio não encontrado");
  const raw = await prisma.socialPost.findUnique({
    where: { id: found.id },
    select: {
      kind: true,
      authorId: true,
      projectId: true,
      file: { select: { url: true, projectId: true, project: { select: { archivedAt: true } } } },
      track: { select: { id: true, isPublic: true } },
    },
  });
  if (raw.kind !== "track") throw httpError(404, "Áudio não encontrado");
  const post = await withProjectTrack(raw);
  if (post.file) {
    if (!(await audioAllowed({ ...post, file: { ...post.file } }))) throw httpError(404, "Áudio não encontrado");
    return resolveFileUrl(post.file.url);
  }
  if (post.track) {
    const url = await getPublicTrackAudioUrl(post.track.id);
    if (url) return url;
  }
  throw httpError(404, "Áudio não encontrado");
}

function publicPostUrl(shortId) {
  return `${config.webUrl}/p/${shortId}`;
}

module.exports = {
  listCommunity,
  countNew,
  sidebar,
  shareables,
  createPost,
  updatePost,
  deletePost,
  sharePost,
  interest,
  getPublicPost,
  getPostAudioUrl,
  publicPostUrl,
  // para testes
  scorePost,
  reasonOf,
  newShortId,
};
