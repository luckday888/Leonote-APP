// 标签选择器：已有标签过滤、新建与全量保存，数据操作由视图注入

import { el, clear } from '../core/dom';
import type { Tag } from '../ipc/tags';
import { openModal } from './modal';

export interface TagPickerOptions {
  tags: Tag[];
  selectedPids: string[];
  onCreate(name: string): Promise<Tag>;
  onChange(pids: string[]): Promise<void>;
  onError(error: unknown): void;
}

/** 笔记标签选择组件 */
export class TagPicker {
  private tags: Tag[];
  private selected: Set<string>;
  private closeDialog: (() => void) | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly options: TagPickerOptions,
  ) {
    this.tags = [...options.tags];
    this.selected = new Set(options.selectedPids);
    this.render();
  }

  destroy(): void {
    this.closeDialog?.();
    clear(this.container);
  }

  private render(): void {
    clear(this.container);
    this.container.classList.add('tag-picker');
    for (const tag of this.tags.filter((item) => this.selected.has(item.pid))) {
      const chip = el('span', { class: 'tag-chip' }, tag.name);
      const remove = el('button', { 'aria-label': `移除标签 ${tag.name}` }, '×');
      remove.addEventListener('click', () => {
        void this.save(new Set([...this.selected].filter((pid) => pid !== tag.pid)));
      });
      chip.appendChild(remove);
      this.container.appendChild(chip);
    }
    const add = el('button', { class: 'tag-add', type: 'button' }, '+ 标签');
    add.addEventListener('click', () => this.open());
    this.container.appendChild(add);
  }

  private open(): void {
    const content = el('div', { class: 'tag-dialog' });
    const search = el('input', { class: 'input', placeholder: '搜索或新建标签', 'aria-label': '标签名称' });
    const list = el('div', { class: 'tag-options' });
    content.append(search, list);
    this.closeDialog = openModal({ title: '选择标签', content });

    const renderOptions = (): void => {
      clear(list);
      const keyword = search.value.trim().toLocaleLowerCase();
      const filtered = this.tags.filter((tag) => tag.name.toLocaleLowerCase().includes(keyword));
      for (const tag of filtered) {
        const label = el('label', { class: 'tag-option' });
        const checkbox = el('input', { type: 'checkbox', value: tag.pid });
        checkbox.checked = this.selected.has(tag.pid);
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) this.selected.add(tag.pid);
          else this.selected.delete(tag.pid);
        });
        label.append(checkbox, el('span', {}, tag.name));
        list.appendChild(label);
      }
      if (keyword && !this.tags.some((tag) => tag.name.toLocaleLowerCase() === keyword)) {
        const create = el('button', { class: 'tag-create', type: 'button' }, `新建“${search.value.trim()}”`);
        create.addEventListener('click', () => {
          void (async () => {
            try {
              const created = await this.options.onCreate(search.value.trim());
              this.tags.push(created);
              this.selected.add(created.pid);
              renderOptions();
            } catch (err) {
              this.options.onError(err);
            }
          })();
        });
        list.appendChild(create);
      }
    };
    search.addEventListener('input', renderOptions);
    renderOptions();

    const footer = el('div', { class: 'modal-actions' });
    const done = el('button', { class: 'primary' }, '完成');
    footer.appendChild(done);
    content.appendChild(footer);
    done.addEventListener('click', () => {
      void this.save(this.selected).then((saved) => {
        if (saved) this.closeDialog?.();
      });
    });
    search.focus();
  }

  private async save(selected: Set<string>): Promise<boolean> {
    try {
      await this.options.onChange([...selected]);
      this.selected = new Set(selected);
      this.render();
      return true;
    } catch (err) {
      this.options.onError(err);
      return false;
    }
  }
}
