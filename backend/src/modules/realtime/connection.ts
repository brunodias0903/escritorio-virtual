import {
  ClientMessageSchema,
  callKey,
  callRoomName,
  canManageDesks,
  canManageServer,
  canViewChannel,
  defaultAppearance,
  effectiveTiersOf,
  isUnavailableStatus,
  normalizeEmail,
  sortPeople,
  type AccountTier,
  type ChannelInfo,
  type ClientMessage,
  type DeskInfo,
  type Person,
  type ServerMessage,
} from '../../shared/domain/index.js';
import type { Result } from '../../shared/result.js';
import type { LocalAccountRepository } from '../auth/auth.repository.js';
import type { AuthService } from '../auth/auth.service.js';
import type { SessionClaims } from '../auth/token.js';
import type { ChatService } from '../chat/chat.service.js';
import type { ChatPushInput } from '../notifications/push.service.js';
import type { DeskService } from '../desks/desks.service.js';
import type { MediaService } from '../media/media.service.js';
import type { OfficeService } from '../office/office.service.js';
import type { ProfileRepository } from '../office/profile.repository.js';
import type { ServerRepository } from '../workspace/workspace.repository.js';
import type { Cluster } from './cluster.js';

export type ConnectionDeps = {
  /** Id desta ligação (também o id do jogador no escritório). */
  id: string;
  office: OfficeService;
  cluster: Cluster;
  auth: AuthService;
  chat: ChatService;
  desks: DeskService;
  media: MediaService;
  profiles: ProfileRepository;
  /** Contas: nome, nickname e cargo de quem já se cadastrou (lista de pessoas). */
  accounts: LocalAccountRepository;
  servers?: ServerRepository;
  /** Entrega Push sem bloquear o fluxo normal do chat. */
  pushChat?: (input: ChatPushInput) => Promise<void>;
  /** Envia uma mensagem só a esta ligação. */
  send: (message: ServerMessage) => void;
  close: (code: number, reason: string) => void;
  /** Passa a entregar mensagens do escritório a esta ligação. */
  attach: () => void;
  detach: () => void;
  /** Reivindica a sessão ativa para o e-mail; devolve true se outro dispositivo foi deslocado. */
  claimSession?: (email: string) => Promise<boolean>;
  /** Libera o registro da sessão ativa quando o socket fecha. */
  releaseSession?: (email: string) => void;
  now?: () => number;
};

type State = 'new' | 'joining' | 'joined' | 'displaced';

/** Enquanto anda, grava o lugar no máximo a cada este tempo (além de gravar ao sair). */
export const POSITION_SAVE_MS = 5000;

/**
 * Uma pessoa conectada. Recebe os pedidos dela (já lidos do JSON) e decide o
 * que fazer. Não conhece sockets: quem a usa entrega e recebe as mensagens.
 */
export class Connection {
  private state: State = 'new';
  private closed = false;
  private claims: SessionClaims | null = null;
  private serverId = 'default';
  private savedAt = 0;
  private readonly deps: ConnectionDeps;
  private readonly now: () => number;

  constructor(deps: ConnectionDeps) {
    this.deps = deps;
    this.now = deps.now ?? Date.now;
  }

  get joined(): boolean {
    return this.state === 'joined';
  }

  /** Há uma entrada em andamento ou concluída (o tempo de espera do login acabou de valer). */
  get started(): boolean {
    return this.state !== 'new';
  }

  async handle(data: unknown): Promise<void> {
    const parsed = ClientMessageSchema.safeParse(data);
    if (!parsed.success) return;
    const message = parsed.data;

    if (message.type === 'join') {
      if (this.state === 'new') {
        await this.join(message.token, message.serverId);
      }
      return;
    }
    if (message.type === 'takeover') {
      if (this.state === 'displaced' && this.claims) {
        await this.activate(this.claims);
      }
      return;
    }
    if (this.state !== 'joined' || !this.claims) return;
    await this.handleJoined(this.claims, message);
  }

  /** Desloca esta conexão porque outro dispositivo assumiu a mesma conta. */
  async displace(): Promise<void> {
    if (this.state !== 'joined') return;
    const { id, office, cluster } = this.deps;
    this.state = 'displaced';
    this.deps.detach();
    await this.savePosition();
    await cluster.dispatch(id, office.leave(id));
    await cluster.playerLeft(id);
    this.deps.send({ type: 'sessionDisplaced', reason: 'other_device' });
  }

  /** Desconecta imediatamente por ação de moderação (ban, kick, restrição ou remoção). */
  async kick(
    action: 'banned' | 'kicked' | 'restricted' | 'removed',
    reason?: string,
  ): Promise<void> {
    const claims = this.claims;
    if (claims) {
      await this.deps.auth.logout(claims);
      this.deps.releaseSession?.(claims.email);
    }
    if (this.state === 'joined') {
      const { id, office, cluster } = this.deps;
      this.state = 'new';
      this.deps.detach();
      await cluster.dispatch(id, office.leave(id));
      await cluster.playerLeft(id);
    } else {
      this.state = 'new';
      this.deps.detach();
    }
    this.deps.send({
      type: 'accountModerated',
      action,
      ...(reason ? { reason } : {}),
    });
    this.deps.close(4403, action);
  }

  /** A ligação caiu: tira a pessoa do escritório e avisa os outros. */
  async dispose(): Promise<void> {
    this.closed = true;
    if (this.claims) this.deps.releaseSession?.(this.claims.email);
    if (this.state !== 'joined') {
      this.state = 'new';
      this.deps.detach();
      return;
    }
    const { id, office, cluster } = this.deps;
    this.state = 'new';
    this.deps.detach();
    await this.savePosition();
    await cluster.dispatch(id, office.leave(id));
    await cluster.playerLeft(id);
  }

  /** Verifica se o e-mail pertence ao servidor atual e não está banido. */
  private async isServerMember(email: string): Promise<boolean> {
    const account = await this.deps.accounts.byEmail(email);
    if (account?.bannedAt) return false;
    if (this.serverId === 'default' || !this.deps.servers) return true;
    return this.deps.servers.isMember(this.serverId, email);
  }

  /** Canais visíveis no servidor atual, ocultando DMs com quem não pertence ao servidor. */
  private async visibleChannels(
    claims: SessionClaims,
    tiers: readonly AccountTier[],
  ): Promise<ChannelInfo[]> {
    const channels = await this.deps.chat.channelsFor(
      claims.email,
      tiers,
      this.serverId,
    );
    const filtered = await Promise.all(
      channels.map(async (channel) => {
        if (channel.kind !== 'dm') return channel;
        const other = channel.members.find((m) => m.email !== claims.email);
        if (!other) return null;
        return (await this.isServerMember(other.email)) ? channel : null;
      }),
    );
    return filtered.filter((c): c is ChannelInfo => c !== null);
  }

  /** Pessoas elegíveis para conversa direta no servidor atual. */
  private async directoryPeople(): Promise<{ email: string; name: string }[]> {
    const accounts = await this.deps.accounts.all();
    const banned = new Set(
      accounts.filter((a) => a.bannedAt).map((a) => a.email),
    );
    const byEmail = new Map<string, string>();
    const profiles = await this.deps.chat.directory(
      this.serverId === 'default' ? 200 : 1000,
    );
    for (const profile of profiles) {
      if (!banned.has(profile.email)) {
        byEmail.set(profile.email, profile.name);
      }
    }
    for (const account of accounts) {
      if (account.bannedAt || byEmail.has(account.email)) continue;
      if (this.serverId === 'default' || !this.deps.servers) {
        byEmail.set(account.email, account.fullName);
      } else if (
        await this.deps.servers.isMember(this.serverId, account.email)
      ) {
        byEmail.set(account.email, account.fullName);
      }
    }
    const entries = [...byEmail.entries()];
    const allowed =
      this.serverId !== 'default' && this.deps.servers
        ? (
            await Promise.all(
              entries.map(async ([email, name]) =>
                (await this.deps.servers!.isMember(this.serverId, email))
                  ? { email, name }
                  : null,
              ),
            )
          ).filter((p): p is { email: string; name: string } => p !== null)
        : entries.map(([email, name]) => ({ email, name }));
    return allowed.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Todas as contas, com o status de quem está online agora. */
  private async people(): Promise<Person[]> {
    const online = new Map(
      this.deps.office
        .everyone(this.serverId)
        .filter((p) => p.email)
        .map((p) => [p.email!, p]),
    );
    const accounts = (await this.deps.accounts.all()).filter(
      (a) => !a.bannedAt,
    );
    let visibleAccounts = accounts;
    const memberRolesMap = new Map<
      string,
      { tier: AccountTier; secondaryTiers: AccountTier[] }
    >();
    if (this.serverId !== 'default' && this.deps.servers) {
      const checks = await Promise.all(
        accounts.map(async (a) => ({
          a,
          member: await this.deps.servers!.isMember(this.serverId, a.email),
          roles: await this.deps.servers!.getMemberRoles?.(
            this.serverId,
            a.email,
          ),
        })),
      );
      visibleAccounts = checks.filter((c) => c.member).map((c) => c.a);
      for (const c of checks) {
        if (c.member && c.roles) memberRolesMap.set(c.a.email, c.roles);
      }
    }
    const people: Person[] = visibleAccounts.map((a) => {
      const player = online.get(a.email);
      const isMaster = a.tier === 'master';
      const srvRoles =
        this.serverId !== 'default' && !isMaster
          ? memberRolesMap.get(a.email)
          : undefined;
      const tier =
        this.serverId !== 'default' && !isMaster
          ? (srvRoles?.tier ?? 'member')
          : a.tier;
      const secondaryTiers =
        this.serverId !== 'default' && !isMaster
          ? (srvRoles?.secondaryTiers ?? [])
          : a.secondaryTiers;
      return {
        email: a.email,
        name: a.fullName,
        nickname: a.nickname,
        role: a.role,
        ...(tier ? { tier } : {}),
        ...(secondaryTiers?.length ? { secondaryTiers } : {}),
        status: player?.status ?? 'offline',
        appearance: player?.appearance ?? null,
        map: player?.map ?? null,
      };
    });
    // Quem está online sem conta (ex.: sessão antiga) também aparece.
    const known = new Set(accounts.map((a) => a.email));
    for (const [email, p] of online) {
      if (known.has(email)) continue;
      people.push({
        email,
        name: p.name,
        nickname: '',
        role: '',
        status: p.status,
        appearance: p.appearance,
        map: p.map,
      });
    }
    // Offline: a aparência guardada no perfil.
    const missing = people.filter((p) => !p.appearance).map((p) => p.email);
    await Promise.all(
      missing.map(async (email) => {
        const profile = await this.deps.profiles.get(email);
        const person = people.find((p) => p.email === email)!;
        person.appearance = profile?.appearance ?? null;
      }),
    );
    return sortPeople(people);
  }

  private async tiersForEmail(
    email: string,
    fallbackAdmin = false,
  ): Promise<AccountTier[]> {
    const account = await this.deps.accounts.byEmail(email);
    if (account?.tier === 'master') return ['master'];
    if (this.serverId !== 'default' && this.deps.servers?.getMemberRoles) {
      const roles = await this.deps.servers.getMemberRoles(
        this.serverId,
        email,
      );
      return roles
        ? effectiveTiersOf(roles.tier, roles.secondaryTiers)
        : ['member'];
    }
    const primary = account?.tier ?? (fallbackAdmin ? 'admin' : 'member');
    return effectiveTiersOf(primary, account?.secondaryTiers);
  }

  private async effectiveTiers(claims: SessionClaims): Promise<AccountTier[]> {
    return this.tiersForEmail(claims.email, claims.admin);
  }

  /** Grava onde a pessoa está, para ela voltar ao mesmo lugar ao entrar de novo. */
  private async savePosition(): Promise<void> {
    const player = this.deps.office.players.get(this.deps.id);
    if (!player || !this.claims) return;
    this.savedAt = this.now();
    await this.deps.profiles.setPosition(
      this.claims.email,
      {
        map: player.map,
        x: player.x,
        y: player.y,
      },
      this.serverId,
    );
  }

  /** Avisa todo mundo da mudança numa mesinha, ou só quem pediu do erro. */
  private async announceDesk(result: Result<DeskInfo>): Promise<void> {
    if (!result.ok) {
      return this.deps.send({ type: 'deskError', code: result.error });
    }
    this.deps.office.setDeskLock(result.value, this.serverId);
    await this.deps.cluster.dispatch(this.deps.id, [
      {
        to: 'all',
        serverId: this.serverId,
        message: { type: 'desk', desk: result.value },
      },
    ]);
  }

  private async join(
    sessionToken: string,
    serverId = 'default',
  ): Promise<void> {
    const claims = await this.deps.auth.authenticate(sessionToken);
    if (!claims) return this.deps.close(4401, 'unauthorized');
    if (serverId !== 'default' && this.deps.servers) {
      const allowed = await this.deps.servers.isMember(serverId, claims.email);
      if (!allowed) return this.deps.close(4403, 'forbidden');
    }
    this.claims = claims;
    this.serverId = serverId;
    await this.activate(claims);
  }

  private async activate(claims: SessionClaims): Promise<void> {
    const { id, office, cluster, chat, profiles } = this.deps;
    this.state = 'joining';

    const hadOther = (await this.deps.claimSession?.(claims.email)) ?? false;
    if (this.closed) {
      this.deps.releaseSession?.(claims.email);
      return;
    }

    await profiles.touch(claims.email, claims.name, this.now());
    const profile = await profiles.get(claims.email);
    const savedPosition = await profiles.getPosition(
      claims.email,
      this.serverId,
    );
    const serverDesks = await this.deps.desks.list(this.serverId);
    office.syncDesks(serverDesks, this.serverId);
    office.replaceRemote(await cluster.remotePlayers());
    if (this.closed) {
      this.deps.releaseSession?.(claims.email);
      return;
    }

    this.deps.attach();
    const outgoing = office.join(
      id,
      claims.name,
      claims.email,
      profile?.appearance ?? defaultAppearance(claims.email),
      savedPosition,
      this.serverId,
    );
    this.state = 'joined';

    const tiers = await this.effectiveTiers(claims);
    const channels = await this.visibleChannels(claims, tiers);
    const visibleChannelIds = new Set(channels.map((c) => c.id));
    const history = (
      await chat.history(claims.email, tiers, this.serverId)
    ).filter((msg) => visibleChannelIds.has(msg.channel));
    if (this.closed || this.state !== 'joined') return;
    this.deps.send({
      type: 'channels',
      channels,
    });
    this.deps.send({
      type: 'history',
      messages: history,
    });
    this.deps.send({
      type: 'desks',
      desks: serverDesks,
    });
    if (this.closed || this.state !== 'joined') return;
    await cluster.dispatch(id, outgoing);
    const joinedPlayer = office.players.get(id);
    if (this.closed || this.state !== 'joined' || !joinedPlayer) return;
    await cluster.playerChanged(joinedPlayer);
    if (hadOther) {
      this.deps.send({ type: 'multiDeviceNotice', activeElsewhere: true });
    }
    // A pessoa mudou nome ou cargo na conta: a mesa dela mostra os novos para todos.
    const desk = await this.deps.desks.syncOwner(
      {
        email: claims.email,
        name: joinedPlayer.name,
        role: claims.role,
      },
      this.serverId,
    );
    if (desk) {
      await cluster.dispatch(id, [
        { to: 'all', serverId: this.serverId, message: { type: 'desk', desk } },
      ]);
    }
  }

  private async handleJoined(
    claims: SessionClaims,
    message: Exclude<ClientMessage, { type: 'join' }>,
  ): Promise<void> {
    const { id, office, cluster, chat, media, profiles, send } = this.deps;
    const player = office.players.get(id);
    if (!player) return;

    switch (message.type) {
      case 'move': {
        await cluster.dispatch(id, office.move(id, message.x, message.y));
        if (this.now() - this.savedAt >= POSITION_SAVE_MS) {
          await this.savePosition();
        }
        return;
      }
      case 'status':
        return cluster.dispatch(id, office.setStatus(id, message.status));
      case 'emote':
        return cluster.dispatch(id, office.emote(id, message.emote));

      case 'nudge':
        return cluster.dispatch(
          id,
          office.nudge(id, message.email, message.source),
        );

      case 'appearance': {
        await profiles.setAppearance(claims.email, message.appearance);
        return cluster.dispatch(
          id,
          office.setAppearance(id, message.appearance),
        );
      }

      case 'chat': {
        const tiers = await this.effectiveTiers(claims);
        const result = await chat.send(
          {
            email: claims.email,
            name: player.name,
            color: player.color,
            tier: tiers[0] ?? 'tester',
            tiers,
          },
          message.channel,
          message.text,
          message.threadId,
          {
            ...(message.attachmentIds
              ? { attachmentIds: message.attachmentIds }
              : {}),
            ...(message.poll ? { poll: message.poll } : {}),
          },
        );
        if (!result.ok) {
          // Restrição automática no chat (mute por abuso/ódio): remove a mesa do usuário.
          if (result.error === 'chat_muted') {
            const freed = await this.deps.desks.releaseByOwner(
              claims.email,
              this.serverId,
            );
            if (freed) {
              this.deps.office.setDeskLock(freed, this.serverId);
              await cluster.dispatch(id, [
                {
                  to: 'all',
                  serverId: this.serverId,
                  message: { type: 'desk', desk: freed },
                },
              ]);
            }
          }
          return send({ type: 'chatError', code: result.error });
        }
        if (result.value.warning) {
          send({ type: 'chatError', code: result.value.warning });
        }
        let recipients = result.value.emails;
        if (!recipients && result.value.restrictedAccess) {
          const accessRule = result.value.restrictedAccess;
          const onlineEmails = [
            ...new Set(
              office
                .everyone(this.serverId)
                .map((p) => p.email)
                .filter((e): e is string => Boolean(e)),
            ),
          ];
          const allowed: string[] = [];
          await Promise.all(
            onlineEmails.map(async (email) => {
              const accTiers = await this.tiersForEmail(email);
              if (canViewChannel(accessRule, accTiers, email)) {
                allowed.push(email);
              }
            }),
          );
          if (!allowed.includes(claims.email)) allowed.push(claims.email);
          recipients = allowed;
        }
        await cluster.dispatch(id, [
          {
            to: 'all',
            message: { type: 'chat', message: result.value.message },
            ...(recipients ? { emails: recipients } : {}),
          },
        ]);
        const pushChat = this.deps.pushChat;
        if (pushChat) {
          void (async () => {
            const channel = await chat.channelById(message.channel);
            if (!channel) return;
            let pushRecipients = result.value.emails ?? [];
            if (channel.kind === 'public') {
              const members = await this.deps.servers?.listMemberEmails?.(
                this.serverId,
              );
              const candidates =
                members ??
                office
                  .everyone(this.serverId)
                  .map((person) => person.email)
                  .filter((email): email is string => Boolean(email));
              const allowed: string[] = [];
              await Promise.all(
                [...new Set(candidates)].map(async (email) => {
                  const memberTiers = await this.tiersForEmail(email);
                  if (canViewChannel(channel, memberTiers, email)) {
                    allowed.push(email);
                  }
                }),
              );
              pushRecipients = allowed;
            }
            const [server, senderProfile] = await Promise.all([
              this.deps.servers?.get(this.serverId),
              this.deps.profiles.get(claims.email),
            ]);
            await pushChat({
              recipients: pushRecipients,
              senderEmail: claims.email,
              senderName: player.name,
              senderAppearance: senderProfile?.appearance,
              serverId: this.serverId,
              serverName: server?.name ?? this.serverId,
              channelId: channel.id,
              channelName: channel.name,
              channelKind: channel.kind,
              messageId: result.value.message.id,
              text:
                result.value.message.text ||
                (result.value.message.poll
                  ? `Enquete: ${result.value.message.poll.question}`
                  : result.value.message.attachments?.length
                    ? 'Enviou um anexo'
                    : ''),
              mentions: result.value.message.mentions,
            });
          })().catch((error: unknown) => {
            console.error('[push] falha ao preparar notificação:', error);
          });
        }
        await this.notifyCrossServerUnread(
          claims.email,
          message.channel,
          result.value.message.at,
          result.value.emails,
          result.value.restrictedAccess,
        );
        return;
      }

      case 'editChat': {
        const tiers = await this.effectiveTiers(claims);
        const result = await chat.editMessage(
          {
            email: claims.email,
            name: player.name,
            color: player.color,
            tier: tiers[0] ?? 'tester',
            tiers,
          },
          message.channel,
          message.messageId,
          message.text,
        );
        if (!result.ok) return send({ type: 'chatError', code: result.error });
        const recipients = await this.chatRecipients(
          claims.email,
          result.value.emails,
          result.value.restrictedAccess,
        );
        return cluster.dispatch(id, [
          {
            to: 'all',
            message: { type: 'chatUpdated', message: result.value.message },
            ...(recipients ? { emails: recipients } : {}),
          },
        ]);
      }

      case 'deleteChat': {
        const tiers = await this.effectiveTiers(claims);
        const result = await chat.deleteMessage(
          {
            email: claims.email,
            name: player.name,
            color: player.color,
            tier: tiers[0] ?? 'tester',
            tiers,
          },
          message.channel,
          message.messageId,
        );
        if (!result.ok) return send({ type: 'chatError', code: result.error });
        const recipients = await this.chatRecipients(
          claims.email,
          result.value.emails,
          result.value.restrictedAccess,
        );
        return cluster.dispatch(id, [
          {
            to: 'all',
            message: { type: 'chatUpdated', message: result.value.message },
            ...(recipients ? { emails: recipients } : {}),
          },
        ]);
      }

      case 'reactChat': {
        const tiers = await this.effectiveTiers(claims);
        const result = await chat.toggleReaction(
          {
            email: claims.email,
            name: player.name,
            color: player.color,
            tier: tiers[0] ?? 'tester',
            tiers,
          },
          message.channel,
          message.messageId,
          message.emoji,
        );
        if (!result.ok) return send({ type: 'chatError', code: result.error });
        const recipients = await this.chatRecipients(
          claims.email,
          result.value.emails,
          result.value.restrictedAccess,
        );
        return cluster.dispatch(id, [
          {
            to: 'all',
            message: { type: 'chatUpdated', message: result.value.message },
            ...(recipients ? { emails: recipients } : {}),
          },
        ]);
      }

      case 'votePoll': {
        const tiers = await this.effectiveTiers(claims);
        const result = await chat.votePoll(
          {
            email: claims.email,
            name: player.name,
            color: player.color,
            tier: tiers[0] ?? 'tester',
            tiers,
          },
          message.channel,
          message.messageId,
          message.optionId,
        );
        if (!result.ok) return send({ type: 'chatError', code: result.error });
        const recipients = await this.chatRecipients(
          claims.email,
          result.value.emails,
          result.value.restrictedAccess,
        );
        return cluster.dispatch(id, [
          {
            to: 'all',
            message: { type: 'chatUpdated', message: result.value.message },
            ...(recipients ? { emails: recipients } : {}),
          },
        ]);
      }

      case 'pinChat': {
        const tiers = await this.effectiveTiers(claims);
        const result = await chat.setPinned(
          {
            email: claims.email,
            name: player.name,
            color: player.color,
            tier: tiers[0] ?? 'tester',
            tiers,
          },
          message.channel,
          message.messageId,
          message.pinned,
        );
        if (!result.ok) return send({ type: 'chatError', code: result.error });
        const recipients = await this.chatRecipients(
          claims.email,
          result.value.emails,
          result.value.restrictedAccess,
        );
        return cluster.dispatch(id, [
          {
            to: 'all',
            message: { type: 'chatUpdated', message: result.value.message },
            ...(recipients ? { emails: recipients } : {}),
          },
        ]);
      }

      case 'typing': {
        const tiers = await this.effectiveTiers(claims);
        const result = await chat.typingTargets(
          claims.email,
          message.channel,
          tiers,
        );
        if (!result.ok) return;
        const recipients = await this.chatRecipients(
          claims.email,
          result.value.emails,
          result.value.restrictedAccess,
        );
        return cluster.dispatch(id, [
          {
            to: 'others',
            message: {
              type: 'typing',
              channel: message.channel,
              userId: claims.email,
              name: player.name,
              typing: message.typing,
            },
            ...(recipients ? { emails: recipients } : {}),
          },
        ]);
      }

      case 'thread': {
        const tiers = await this.effectiveTiers(claims);
        const result = await chat.thread(claims.email, message.threadId, tiers);
        if (!result.ok) return send({ type: 'chatError', code: result.error });
        return send({
          type: 'thread',
          threadId: message.threadId,
          messages: result.value,
        });
      }

      case 'markRead': {
        const tiers = await this.effectiveTiers(claims);
        await chat.markRead(claims.email, message.channel, tiers);
        return;
      }

      case 'channels': {
        const tiers = await this.effectiveTiers(claims);
        return send({
          type: 'channels',
          channels: await this.visibleChannels(claims, tiers),
        });
      }

      case 'createChannel': {
        const tiers = await this.effectiveTiers(claims);
        if (!canManageServer(tiers)) {
          return send({ type: 'chatError', code: 'forbidden' });
        }
        const result = await chat.createChannel(
          claims.email,
          message.name,
          this.serverId,
        );
        if (!result.ok) return send({ type: 'chatError', code: result.error });
        send({ type: 'channelOpened', channel: result.value });
        return cluster.dispatch(id, [
          {
            to: 'all',
            serverId: this.serverId,
            message: { type: 'channelsChanged' },
          },
        ]);
      }

      case 'archiveChannel': {
        const tiers = await this.effectiveTiers(claims);
        const result = await chat.archiveChannel(
          claims.email,
          message.id,
          canManageServer(tiers),
        );
        if (!result.ok) return send({ type: 'chatError', code: result.error });
        return cluster.dispatch(id, [
          {
            to: 'all',
            serverId: this.serverId,
            message: { type: 'channelsChanged' },
          },
        ]);
      }

      case 'openDm': {
        const targetEmail = normalizeEmail(message.email);
        if (targetEmail !== claims.email) {
          if (!(await this.isServerMember(targetEmail))) {
            return send({ type: 'chatError', code: 'forbidden' });
          }
          if (!(await profiles.get(targetEmail))) {
            const targetAccount = await this.deps.accounts.byEmail(targetEmail);
            if (targetAccount && !targetAccount.bannedAt) {
              await profiles.touch(
                targetAccount.email,
                targetAccount.fullName,
                this.now(),
              );
            }
          }
        }
        const result = await chat.openDirect(
          claims.email,
          targetEmail,
          this.serverId,
        );
        if (!result.ok) return send({ type: 'chatError', code: result.error });
        send({ type: 'channelOpened', channel: result.value });
        const emails = result.value.members.map((m) => m.email);
        return cluster.dispatch(id, [
          {
            to: 'others',
            serverId: this.serverId,
            message: { type: 'channelsChanged' },
            emails,
          },
        ]);
      }

      case 'deskAdopt': {
        const result = await this.deps.desks.adopt(
          { email: claims.email, name: player.name, role: claims.role },
          player,
          message.deskId,
          this.serverId,
        );
        return this.announceDesk(result);
      }

      case 'deskRelease': {
        const tiers = await this.effectiveTiers(claims);
        const result = await this.deps.desks.release(
          { email: claims.email, admin: canManageDesks(tiers) },
          player.map,
          message.deskId,
          this.serverId,
        );
        return this.announceDesk(result);
      }

      case 'deskConfig': {
        const result = await this.deps.desks.configure(
          claims.email,
          player.map,
          message.deskId,
          message.config,
          this.serverId,
        );
        return this.announceDesk(result);
      }

      case 'deskMove': {
        const occupied = office
          .playersIn(player.map, undefined, this.serverId)
          .map((p) => ({ x: p.x, y: p.y }));
        const result = await this.deps.desks.move(
          claims.email,
          player.map,
          message.deskId,
          message.col,
          message.row,
          occupied,
          this.serverId,
        );
        return this.announceDesk(result);
      }

      case 'people':
        return send({ type: 'people', people: await this.people() });

      case 'directory': {
        return send({
          type: 'directory',
          people: await this.directoryPeople(),
        });
      }

      case 'media': {
        // Nos status indisponíveis (Ocupado, Tomando um café ou Almoçando) o usuário não entra em chamadas.
        if (isUnavailableStatus(player.status)) {
          return send({ type: 'mediaNone' });
        }
        // Cada zona (mesa ou sala de reunião) tem a sua chamada.
        // Na estrada, só conversa quem está perto; sozinho, nenhuma.
        const zone = callKey(
          office.mapOf(player.map, this.serverId),
          player,
          office.playersIn(player.map, undefined, this.serverId),
        );
        if (!zone) return send({ type: 'mediaNone' });
        const access = await media.accessFor(
          id,
          player.name,
          callRoomName(
            player.map,
            this.serverId === 'default' ? zone : `${this.serverId}:${zone}`,
          ),
        );
        return send(
          access
            ? { type: 'media', zone, url: access.url, token: access.token }
            : { type: 'mediaUnavailable' },
        );
      }

      case 'callReaction': {
        const playersInMap = office.playersIn(
          player.map,
          undefined,
          this.serverId,
        );
        const mapObj = office.mapOf(player.map, this.serverId);
        const senderZone = callKey(mapObj, player, playersInMap);
        const recipients = new Set<string>([claims.email]);
        if (senderZone) {
          for (const other of playersInMap) {
            if (!other.email) continue;
            if (callKey(mapObj, other, playersInMap) === senderZone) {
              recipients.add(other.email);
            }
          }
        }
        const reactionMsg = {
          type: 'callReaction' as const,
          id: `${id}:${this.now()}:${Math.random().toString(36).slice(2, 7)}`,
          from: id,
          author: player.name,
          emoji: message.emoji,
          at: this.now(),
        };
        await cluster.dispatch(id, [
          {
            to: 'all',
            serverId: this.serverId,
            map: player.map,
            emails: [...recipients],
            message: reactionMsg,
          },
        ]);
        return;
      }
    }
  }

  private async chatRecipients(
    senderEmail: string,
    emails?: string[],
    restrictedAccess?: Parameters<typeof canViewChannel>[0],
  ): Promise<string[] | undefined> {
    if (emails || !restrictedAccess) return emails;
    const onlineEmails = [
      ...new Set(
        this.deps.office
          .everyone(this.serverId)
          .map((p) => p.email)
          .filter((e): e is string => Boolean(e)),
      ),
    ];
    const allowed: string[] = [];
    await Promise.all(
      onlineEmails.map(async (email) => {
        const accTiers = await this.tiersForEmail(email);
        if (canViewChannel(restrictedAccess, accTiers, email)) {
          allowed.push(email);
        }
      }),
    );
    if (!allowed.includes(senderEmail)) allowed.push(senderEmail);
    return allowed;
  }

  /**
   * Avisa usuários online conectados em OUTROS servidores que receberam nova
   * mensagem neste servidor, atualizando o contador/badge no rail lateral.
   */
  private async notifyCrossServerUnread(
    senderEmail: string,
    channelId: string,
    messageAt: number,
    dmEmails?: string[],
    restrictedAccess?: Parameters<typeof canViewChannel>[0],
  ): Promise<void> {
    const { id, office, cluster, chat } = this.deps;
    const otherServerEmails = new Set<string>();
    for (const player of office.players.values()) {
      if (!player.email || player.email === senderEmail) continue;
      if (office.serverIdOf(player.id) === this.serverId) continue;
      if (dmEmails && !dmEmails.includes(player.email)) continue;
      otherServerEmails.add(player.email);
    }
    if (otherServerEmails.size === 0) return;

    await Promise.all(
      [...otherServerEmails].map(async (email) => {
        if (this.serverId !== 'default' && this.deps.servers) {
          const member = await this.deps.servers.isMember(this.serverId, email);
          if (!member) return;
        }
        const tiers = await this.tiersForEmail(email);
        if (
          restrictedAccess &&
          !canViewChannel(restrictedAccess, tiers, email)
        ) {
          return;
        }
        const summary = await chat.unreadSummary(email, this.serverId, tiers, {
          [channelId]: messageAt - 1,
        });
        if (summary.unread <= 0 && summary.mentions <= 0) return;
        await cluster.dispatch(id, [
          {
            to: 'all',
            serverId: this.serverId,
            crossServer: true,
            emails: [email],
            message: {
              type: 'serverUnread',
              serverId: this.serverId,
              unread: summary.unread,
              mentions: summary.mentions,
            },
          },
        ]);
      }),
    );
  }
}
