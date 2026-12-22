import { afterEach, describe, expect, it } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import ConfirmDialog from '../../src/components/ConfirmDialog.vue';

const mounted = [];
const triggers = [];

function makeTrigger() {
  const trigger = document.createElement('button');
  trigger.textContent = 'Delete trip Lisbon';
  document.body.appendChild(trigger);
  triggers.push(trigger);
  return trigger;
}

function mountDialog(open) {
  const wrapper = mount(ConfirmDialog, {
    props: {
      open,
      title: 'Delete trip?',
      message: 'Delete ‘Lisbon’ and all its people, expenses, and payments? This cannot be undone.',
      confirmLabel: 'Delete trip',
      cancelLabel: 'Cancel',
    },
    attachTo: document.body,
  });
  mounted.push(wrapper);
  return wrapper;
}

function buttonWithText(wrapper, text) {
  return wrapper.findAll('button').find((button) => button.text() === text);
}

describe('ConfirmDialog', () => {
  afterEach(() => {
    while (mounted.length) {
      mounted.pop().unmount();
    }
    while (triggers.length) {
      triggers.pop().remove();
    }
    document.body.innerHTML = '';
  });

  it('F2.AC5 canceling or dismissing the confirmation leaves the trip unchanged and returns focus to its trigger', async () => {
    const trigger = makeTrigger();
    trigger.focus();
    const wrapper = mountDialog(false);
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false);

    // Opening moves focus into the dialog, on Cancel, and names the dialog.
    await wrapper.setProps({ open: true });
    await flushPromises();
    const dialog = wrapper.find('[role="alertdialog"]');
    expect(dialog.exists()).toBe(true);
    expect(dialog.attributes('aria-labelledby')).toBe('confirm-dialog-title');
    expect(document.activeElement).toBe(buttonWithText(wrapper, 'Cancel').element);

    // Cancel button: emits cancel and nothing is confirmed.
    await buttonWithText(wrapper, 'Cancel').trigger('click');
    expect(wrapper.emitted('cancel')).toHaveLength(1);
    expect(wrapper.emitted('confirm')).toBeUndefined();

    // The parent closes the dialog in response; focus returns to the trigger.
    await wrapper.setProps({ open: false });
    await flushPromises();
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false);
    expect(document.activeElement).toBe(trigger);

    // Dismissal with Escape: emits cancel and returns focus to the trigger again.
    trigger.focus();
    await wrapper.setProps({ open: true });
    await flushPromises();
    await wrapper.find('[role="alertdialog"]').trigger('keydown', { key: 'Escape' });
    expect(wrapper.emitted('cancel')).toHaveLength(2);
    expect(wrapper.emitted('confirm')).toBeUndefined();
    await wrapper.setProps({ open: false });
    await flushPromises();
    expect(document.activeElement).toBe(trigger);
  });

  it('F2.AC5 keeps keyboard focus inside the dialog while it is open', async () => {
    const wrapper = mountDialog(false);
    await wrapper.setProps({ open: true });
    await flushPromises();

    const cancel = buttonWithText(wrapper, 'Cancel').element;
    const confirm = buttonWithText(wrapper, 'Delete trip').element;
    const dialog = wrapper.find('[role="alertdialog"]');

    // Tab from the last control wraps to the first; Shift+Tab from the first wraps to the last.
    confirm.focus();
    await dialog.trigger('keydown', { key: 'Tab' });
    expect(document.activeElement).toBe(cancel);

    await dialog.trigger('keydown', { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(confirm);

    // Focus that tries to leave the dialog is brought back to Cancel.
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    await flushPromises();
    expect(document.activeElement).toBe(cancel);
    outside.remove();

    await wrapper.setProps({ open: false });
  });

  it('F2.AC5 confirming emits confirm and does not emit cancel', async () => {
    const wrapper = mountDialog(false);
    await wrapper.setProps({ open: true });
    await flushPromises();

    await buttonWithText(wrapper, 'Delete trip').trigger('click');
    expect(wrapper.emitted('confirm')).toHaveLength(1);
    expect(wrapper.emitted('cancel')).toBeUndefined();
  });
});
