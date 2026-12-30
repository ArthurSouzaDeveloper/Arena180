import { PaymentMethod, Prisma, TournamentFormat } from "@prisma/client";
import { prisma } from "../../config/database";
import { AppError, ConflictError, NotFoundError } from "../../domain/errors";
import { normalizePhone, isValidPhone, PHONE_ERROR } from "../../domain/phone";
import { Actor, auditService } from "./auditService";
import { openSessionId } from "./cashService";
import { METHOD_LABELS } from "./financeService";

const fmtMoney = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

type Tx = Prisma.TransactionClient;

async function findTournament(quadraId: string, id: string) {
  const t = await prisma.tournament.findFirst({ where: { id, quadraId } });
  if (!t) throw new NotFoundError("Torneio não encontrado");
  return t;
}

/** Round-robin pairs by the circle method: every team plays every other once. */
export function roundRobin(teamIds: string[]) {
  const ids: (string | null)[] = [...teamIds];
  if (ids.length % 2) ids.push(null);
  const n = ids.length;
  const rounds: { a: string; b: string }[][] = [];
  for (let r = 0; r < n - 1; r++) {
    const round: { a: string; b: string }[] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = ids[i];
      const b = ids[n - 1 - i];
      if (a && b) round.push(r % 2 ? { a: b, b: a } : { a, b });
    }
    rounds.push(round);
    ids.splice(1, 0, ids.pop()!);
  }
  return rounds;
}

/** Standings for a round robin: 3 points a win, 1 a draw. */
function standings(teams: { id: string; name: string }[], matches: { teamAId: string | null; teamBId: string | null; scoreA: number | null; scoreB: number | null }[]) {
  const rows = new Map(teams.map((t) => [t.id, { teamId: t.id, name: t.name, played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, points: 0 }]));
  for (const m of matches) {
    if (m.scoreA === null || m.scoreB === null || !m.teamAId || !m.teamBId) continue;
    const a = rows.get(m.teamAId);
    const b = rows.get(m.teamBId);
    if (!a || !b) continue;
    a.played++;
    b.played++;
    a.goalsFor += m.scoreA;
    a.goalsAgainst += m.scoreB;
    b.goalsFor += m.scoreB;
    b.goalsAgainst += m.scoreA;
    if (m.scoreA > m.scoreB) {
      a.wins++;
      b.losses++;
      a.points += 3;
    } else if (m.scoreA < m.scoreB) {
      b.wins++;
      a.losses++;
      b.points += 3;
    } else {
      a.draws++;
      b.draws++;
      a.points++;
      b.points++;
    }
  }
  return [...rows.values()]
    .map((r) => ({ ...r, goalDiff: r.goalsFor - r.goalsAgainst }))
    .sort((x, y) => y.points - x.points || y.wins - x.wins || y.goalDiff - x.goalDiff || y.goalsFor - x.goalsFor || x.name.localeCompare(y.name));
}

/** Puts a knockout winner in the right slot of the next round (or clears it). */
async function advance(tx: Tx, tournamentId: string, round: number, position: number, winnerId: string | null) {
  const next = await tx.tournamentMatch.findUnique({ where: { tournamentId_round_position: { tournamentId, round: round + 1, position: Math.floor(position / 2) } } });
  if (!next) return;
  if (next.scoreA !== null) throw new ConflictError("A próxima fase desse jogo já tem resultado. Apague aquele resultado antes.");
  await tx.tournamentMatch.update({ where: { id: next.id }, data: position % 2 === 0 ? { teamAId: winnerId } : { teamBId: winnerId } });
}

export const tournamentService = {
  async list(quadraId: string) {
    const list = await prisma.tournament.findMany({
      where: { quadraId },
      orderBy: [{ status: "asc" }, { startDate: "desc" }],
      include: { _count: { select: { teams: true } } },
    });
    return list.map(({ _count, ...t }) => ({ ...t, entryFee: t.entryFee === null ? null : Number(t.entryFee), teams: _count.teams }));
  },

  async get(quadraId: string, id: string) {
    const t = await findTournament(quadraId, id);
    const [teams, matches] = await Promise.all([
      prisma.tournamentTeam.findMany({
        where: { tournamentId: id },
        orderBy: { createdAt: "asc" },
        include: { payments: { where: { voidedAt: null }, select: { id: true, amount: true, method: true } } },
      }),
      prisma.tournamentMatch.findMany({ where: { tournamentId: id }, orderBy: [{ round: "asc" }, { position: "asc" }] }),
    ]);
    const fee = t.entryFee === null ? 0 : Number(t.entryFee);
    const champion =
      t.format === "MATA_MATA" && matches.length
        ? (() => {
            const final = matches.reduce((a, b) => (b.round > a.round ? b : a));
            return final.winnerId ? teams.find((x) => x.id === final.winnerId)?.name ?? null : null;
          })()
        : null;
    return {
      ...t,
      entryFee: t.entryFee === null ? null : fee,
      teams: teams.map(({ payments, ...team }) => ({ ...team, paid: fee > 0 && payments.reduce((s, p) => s + Number(p.amount), 0) >= fee, paymentId: payments[0]?.id ?? null })),
      matches,
      standings: t.format === "PONTOS_CORRIDOS" ? standings(teams, matches) : null,
      champion,
    };
  },

  async create(actor: Actor, input: { name: string; sport?: string | null; format: TournamentFormat; startDate: string; entryFee?: number | null }) {
    const t = await prisma.tournament.create({
      data: { quadraId: actor.quadraId, name: input.name.trim(), sport: input.sport || null, format: input.format, startDate: new Date(input.startDate), entryFee: input.entryFee || null },
    });
    await auditService.record(actor, { action: "tournament.create", entity: "tournament", entityId: t.id, summary: `Criou o torneio ${t.name}` });
    return t;
  },

  async addTeam(actor: Actor, tournamentId: string, input: { name: string; contactName?: string | null; contactPhone?: string | null }) {
    const t = await findTournament(actor.quadraId, tournamentId);
    if (t.status !== "INSCRICOES") throw new AppError("As inscrições desse torneio já fecharam");
    const phone = input.contactPhone ? normalizePhone(input.contactPhone) : null;
    if (phone && !isValidPhone(phone)) throw new AppError(PHONE_ERROR);
    const dup = await prisma.tournamentTeam.findFirst({ where: { tournamentId, name: { equals: input.name.trim(), mode: "insensitive" } } });
    if (dup) throw new ConflictError("Já tem um time com esse nome");
    return prisma.tournamentTeam.create({ data: { tournamentId, name: input.name.trim(), contactName: input.contactName || null, contactPhone: phone } });
  },

  async removeTeam(actor: Actor, teamId: string) {
    const team = await prisma.tournamentTeam.findFirst({ where: { id: teamId, tournament: { quadraId: actor.quadraId } }, include: { tournament: true, payments: { where: { voidedAt: null } } } });
    if (!team) throw new NotFoundError("Time não encontrado");
    if (team.tournament.status !== "INSCRICOES") throw new AppError("Não dá para tirar um time depois que o torneio começou");
    if (team.payments.length) throw new AppError("Esse time já pagou a inscrição. Estorne o pagamento antes de tirar o time.");
    await prisma.tournamentTeam.delete({ where: { id: teamId } });
  },

  async payFee(actor: Actor, teamId: string, method: PaymentMethod) {
    const team = await prisma.tournamentTeam.findFirst({ where: { id: teamId, tournament: { quadraId: actor.quadraId } }, include: { tournament: true } });
    if (!team) throw new NotFoundError("Time não encontrado");
    const fee = Number(team.tournament.entryFee ?? 0);
    if (fee <= 0) throw new AppError("Esse torneio não tem inscrição paga");
    return prisma.$transaction(
      async (tx) => {
        const paid = await tx.payment.aggregate({ where: { tournamentTeamId: teamId, voidedAt: null }, _sum: { amount: true } });
        if (Number(paid._sum.amount ?? 0) >= fee) throw new AppError("Esse time já pagou a inscrição");
        const payment = await tx.payment.create({
          data: {
            quadraId: actor.quadraId,
            tournamentTeamId: teamId,
            amount: fee - Number(paid._sum.amount ?? 0),
            method,
            notes: `Inscrição ${team.tournament.name}`,
            cashSessionId: await openSessionId(tx, actor.quadraId),
            receivedById: actor.userId,
            receivedBy: actor.userName,
          },
        });
        await auditService.record(
          actor,
          { action: "payment.create", entity: "tournament", entityId: team.tournamentId, summary: `Recebeu a inscrição de ${team.name} no ${team.tournament.name}: ${fmtMoney(fee)} (${METHOD_LABELS[method]})` },
          tx,
        );
        return payment;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  },

  /** Closes registrations and draws the games. Teams play in the order they signed up. */
  async start(actor: Actor, id: string) {
    const t = await findTournament(actor.quadraId, id);
    if (t.status !== "INSCRICOES") throw new AppError("Esse torneio já começou");
    const teams = await prisma.tournamentTeam.findMany({ where: { tournamentId: id }, orderBy: { createdAt: "asc" } });
    if (teams.length < 2) throw new AppError("Inscreva pelo menos 2 times");
    if (teams.length > 64) throw new AppError("O limite é de 64 times");

    await prisma.$transaction(async (tx) => {
      if (t.format === "PONTOS_CORRIDOS") {
        const rounds = roundRobin(teams.map((x) => x.id));
        await tx.tournamentMatch.createMany({
          data: rounds.flatMap((games, r) => games.map((g, i) => ({ tournamentId: id, round: r + 1, position: i, teamAId: g.a, teamBId: g.b }))),
        });
      } else {
        let size = 2;
        while (size < teams.length) size *= 2;
        const seeds: (string | null)[] = [...teams.map((x) => x.id), ...Array(size - teams.length).fill(null)];
        const rounds = Math.log2(size);
        const data: Prisma.TournamentMatchCreateManyInput[] = [];
        for (let i = 0; i < size / 2; i++) data.push({ tournamentId: id, round: 1, position: i, teamAId: seeds[i], teamBId: seeds[size - 1 - i] });
        for (let r = 2; r <= rounds; r++) for (let i = 0; i < size / 2 ** r; i++) data.push({ tournamentId: id, round: r, position: i });
        await tx.tournamentMatch.createMany({ data });
        // A team without an opponent goes straight to the next round.
        for (const m of data.filter((d) => d.round === 1 && (!d.teamAId || !d.teamBId))) {
          const winner = (m.teamAId ?? m.teamBId)!;
          await tx.tournamentMatch.update({ where: { tournamentId_round_position: { tournamentId: id, round: 1, position: m.position } }, data: { winnerId: winner } });
          await advance(tx, id, 1, m.position, winner);
        }
      }
      await tx.tournament.update({ where: { id }, data: { status: "EM_ANDAMENTO" } });
      await auditService.record(actor, { action: "tournament.start", entity: "tournament", entityId: id, summary: `Iniciou o torneio ${t.name} com ${teams.length} times` }, tx);
    });
  },

  async setResult(actor: Actor, matchId: string, input: { scoreA: number | null; scoreB: number | null }) {
    const m = await prisma.tournamentMatch.findFirst({ where: { id: matchId, tournament: { quadraId: actor.quadraId } }, include: { tournament: true, teamA: true, teamB: true } });
    if (!m) throw new NotFoundError("Jogo não encontrado");
    if (m.tournament.status === "ENCERRADO") throw new AppError("O torneio já foi encerrado");
    if (!m.teamAId || !m.teamBId) throw new AppError("Esse jogo ainda não tem os dois times");
    const clearing = input.scoreA === null || input.scoreB === null;
    const knockout = m.tournament.format === "MATA_MATA";
    if (!clearing && knockout && input.scoreA === input.scoreB) throw new AppError("No mata-mata não tem empate. Lance o placar com o desempate (pênaltis, tie-break).");

    await prisma.$transaction(async (tx) => {
      const winnerId = clearing ? null : input.scoreA! > input.scoreB! ? m.teamAId : input.scoreB! > input.scoreA! ? m.teamBId : null;
      await tx.tournamentMatch.update({ where: { id: matchId }, data: { scoreA: clearing ? null : input.scoreA, scoreB: clearing ? null : input.scoreB, winnerId } });
      if (knockout) {
        await advance(tx, m.tournamentId, m.round, m.position, winnerId);
        const last = await tx.tournamentMatch.findFirst({ where: { tournamentId: m.tournamentId }, orderBy: { round: "desc" } });
        await tx.tournament.update({ where: { id: m.tournamentId }, data: { status: last?.winnerId ? "ENCERRADO" : "EM_ANDAMENTO" } });
      }
      await auditService.record(
        actor,
        {
          action: "tournament.result",
          entity: "tournament",
          entityId: m.tournamentId,
          summary: clearing ? `Apagou o placar de ${m.teamA!.name} x ${m.teamB!.name}` : `Placar ${m.teamA!.name} ${input.scoreA} x ${input.scoreB} ${m.teamB!.name}`,
        },
        tx,
      );
    });
  },

  async schedule(actor: Actor, matchId: string, input: { courtName?: string | null; scheduledAt?: string | null }) {
    const m = await prisma.tournamentMatch.findFirst({ where: { id: matchId, tournament: { quadraId: actor.quadraId } } });
    if (!m) throw new NotFoundError("Jogo não encontrado");
    return prisma.tournamentMatch.update({
      where: { id: matchId },
      data: { courtName: input.courtName || null, scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null },
    });
  },

  async finish(actor: Actor, id: string) {
    const t = await findTournament(actor.quadraId, id);
    if (t.status !== "EM_ANDAMENTO") throw new AppError("Só dá para encerrar um torneio em andamento");
    await prisma.tournament.update({ where: { id }, data: { status: "ENCERRADO" } });
    await auditService.record(actor, { action: "tournament.finish", entity: "tournament", entityId: id, summary: `Encerrou o torneio ${t.name}` });
  },
};
