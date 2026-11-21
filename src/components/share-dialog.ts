// 分享对话框：链接分享与指定成员授权，网络操作由视图注入

import { el, clear } from '../core/dom';
import {
  sharesList,
  shareCreate,
  shareRevoke,
  shareUpdate,
  supportsUserGrant,
  type CreateShareInput,
  type Share,
  type SharePermission,
  type ShareTargetType,
} from '../ipc/shares';
import { openModal, openConfirm } from './modal';

export interface ShareDialogOptions {
  targetType: ShareTargetType;
  targetPid: string;
  targetTitle: string;
  shares: Share[];
  onCreate(input: CreateShareInput): Promise<Share>;
  onUpdate(input: { pid: string; permission?: SharePermission; expiresAt?: string; password?: string }): Promise<Share>;
  onRevoke(pid: string): Promise<void>;
  onError(error: unknown): void;
}

/** 打开分享管理对话框 */
export function openShareDialog(options: ShareDialogOptions): () => void {
  let shares = [...options.shares];
  let latestUrl: string | null = null;
  const content = el('div', { class: 'share-dialog' });
  const close = openModal({ title: `分享：${options.targetTitle || '无标题'}`, content });

  const create = async (input: CreateShareInput): Promise<void> => {
    try {
      const created = await options.onCreate(input);
      shares = [created, ...shares.filter((item) => item.pid !== created.pid)];
      latestUrl = created.url ?? latestUrl;
      render();
    } catch (err) {
      options.onError(err);
    }
  };

  const render = (): void => {
    clear(content);
    const active = shares.filter((item) => item.status === 'active' || item.status === '');
    const link = active.find((item) => item.share_type === 'link');
    content.appendChild(linkSection(link, latestUrl));
    // 导图与 Todo 域后端仅开放链接分享（恒只读），不提供成员授权入口。
    if (supportsUserGrant(options.targetType)) {
      content.appendChild(memberSection(active.filter((item) => item.share_type === 'user')));
    }
  };

  const linkSection = (link: Share | undefined, url: string | null): HTMLElement => {
    const section = el('section', { class: 'share-section' });
    section.appendChild(el('h3', {}, '链接分享'));
    if (!supportsUserGrant(options.targetType)) {
      section.appendChild(
        el('p', { class: 'muted' }, '该类型仅支持链接分享，访问者只能只读查看。'),
      );
    }
    const password = el('input', { class: 'input', type: 'password', placeholder: '访问密码（留空清除）' });
    const expiry = el('input', { class: 'input', type: 'datetime-local', 'aria-label': '过期时间' });
    if (link?.expires_at) expiry.value = toLocalInput(link.expires_at);
    section.append(password, expiry);
    if (!link) {
      const createButton = el('button', { class: 'primary' }, '创建分享链接');
      createButton.addEventListener('click', () => {
        createButton.disabled = true;
        createButton.textContent = '创建中…';
        void create({
          targetType: options.targetType,
          targetPid: options.targetPid,
          shareType: 'link',
          password: password.value || undefined,
          expiresAt: fromLocalInput(expiry.value),
        }).finally(() => {
          if (!createButton.isConnected) return;
          createButton.disabled = false;
          createButton.textContent = '创建分享链接';
        });
      });
      section.appendChild(createButton);
      return section;
    }

    const urlInput = el('input', { class: 'input', readonly: 'true' });
    urlInput.value = url ?? '链接已创建；重新生成可获取新地址';
    const copy = el('button', {}, '复制');
    copy.disabled = !url;
    copy.addEventListener('click', () => {
      if (url) void navigator.clipboard.writeText(url);
    });
    const regenerate = el('button', {}, '重新生成');
    regenerate.addEventListener('click', () => {
      void create({
        targetType: options.targetType,
        targetPid: options.targetPid,
        shareType: 'link',
        password: password.value || undefined,
        expiresAt: fromLocalInput(expiry.value),
      });
    });
    const save = el('button', {}, '保存设置');
    save.addEventListener('click', () => {
      void options.onUpdate({
        pid: link.pid,
        expiresAt: fromLocalInput(expiry.value) ?? '',
        password: password.value,
      }).then(render).catch(options.onError);
    });
    const revoke = el('button', { class: 'danger-outline' }, '吊销链接');
    revoke.addEventListener('click', () => confirmRevoke(link.pid));
    section.append(urlInput, copy, regenerate, save, revoke);
    return section;
  };

  const memberSection = (members: Share[]): HTMLElement => {
    const section = el('section', { class: 'share-section' });
    section.appendChild(el('h3', {}, '指定成员'));
    const email = el('input', { class: 'input', type: 'email', placeholder: '被授权人邮箱' });
    const permission = el('select', { class: 'select' });
    permission.append(
      el('option', { value: 'read' }, '只读'),
      el('option', { value: 'write' }, '可编辑'),
    );
    const add = el('button', { class: 'primary' }, '添加授权');
    add.addEventListener('click', () => {
      add.disabled = true;
      add.textContent = '授权中…';
      void create({
        targetType: options.targetType,
        targetPid: options.targetPid,
        shareType: 'user',
        toEmail: email.value.trim(),
        permission: permission.value as SharePermission,
      }).finally(() => {
        if (!add.isConnected) return;
        add.disabled = false;
        add.textContent = '添加授权';
      });
    });
    section.append(email, permission, add);
    const list = el('div', { class: 'share-members' });
    for (const member of members) {
      const row = el('div', { class: 'share-member' });
      row.appendChild(el('span', {}, `${member.to_email ?? ''}（${member.permission === 'write' ? '可编辑' : '只读'}）`));
      const toggle = el('button', {}, member.permission === 'write' ? '设为只读' : '设为可编辑');
      toggle.addEventListener('click', () => {
        const next: SharePermission = member.permission === 'write' ? 'read' : 'write';
        void options.onUpdate({ pid: member.pid, permission: next }).then((updated) => {
          member.permission = updated.permission || next;
          render();
        }).catch(options.onError);
      });
      const revoke = el('button', { class: 'danger-outline' }, '收回');
      revoke.addEventListener('click', () => confirmRevoke(member.pid));
      row.append(toggle, revoke);
      list.appendChild(row);
    }
    section.appendChild(list);
    return section;
  };

  const confirmRevoke = (pid: string): void => {
    openConfirm({
      title: '吊销分享',
      message: '吊销后，对应链接或成员授权将立即失效。',
      confirmText: '吊销',
      danger: true,
      onConfirm: () => {
        void options.onRevoke(pid).then(() => {
          shares = shares.filter((item) => item.pid !== pid);
          latestUrl = null;
          render();
        }).catch(options.onError);
      },
    });
  };

  render();
  return close;
}

function fromLocalInput(value: string): string | undefined {
  return value ? new Date(value).toISOString() : undefined;
}

function toLocalInput(value: string): string {
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

/** 拉取目标的既有分享并打开分享对话框；各视图共用此入口。 */
export function openShareForTarget(
  targetType: ShareTargetType,
  targetPid: string,
  targetTitle: string,
  onError: (error: unknown) => void,
): void {
  void (async () => {
    try {
      const shares = (await sharesList()).filter(
        (share) => share.target_type === targetType && share.target_pid === targetPid,
      );
      openShareDialog({
        targetType,
        targetPid,
        targetTitle,
        shares,
        onCreate: (input) => shareCreate(input),
        onUpdate: (input) => shareUpdate(input),
        onRevoke: async (pid) => {
          await shareRevoke(pid);
        },
        onError,
      });
    } catch (err) {
      onError(err);
    }
  })();
}
