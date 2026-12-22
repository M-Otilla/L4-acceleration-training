<script setup>
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';

const props = defineProps({
  open: { type: Boolean, required: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  confirmLabel: { type: String, required: true },
  cancelLabel: { type: String, default: 'Cancel' },
  busy: { type: Boolean, default: false },
});

const emit = defineEmits(['confirm', 'cancel']);

const dialogRef = ref(null);
const cancelButton = ref(null);
const confirmButton = ref(null);
let triggerElement = null;

// Keeps keyboard and assistive-technology focus inside the dialog while it is open.
function keepFocusInside(event) {
  if (dialogRef.value && !dialogRef.value.contains(event.target)) {
    cancelButton.value?.focus();
  }
}

function onKeydown(event) {
  if (event.key === 'Escape') {
    event.preventDefault();
    emit('cancel');
    return;
  }

  if (event.key !== 'Tab') {
    return;
  }

  const first = cancelButton.value;
  const last = confirmButton.value;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      triggerElement = document.activeElement;
      document.addEventListener('focusin', keepFocusInside);
      await nextTick();
      // Cancel is the initial focus so that the destructive action needs a deliberate move.
      cancelButton.value?.focus();
      return;
    }

    document.removeEventListener('focusin', keepFocusInside);
    const target = triggerElement;
    triggerElement = null;
    if (target && target.isConnected) {
      target.focus();
    }
  },
);

onBeforeUnmount(() => {
  document.removeEventListener('focusin', keepFocusInside);
});
</script>

<template>
  <div v-if="open" class="dialog-backdrop">
    <div
      ref="dialogRef"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-message"
      @keydown="onKeydown"
    >
      <h2 id="confirm-dialog-title">{{ title }}</h2>
      <p id="confirm-dialog-message">{{ message }}</p>
      <div class="dialog-actions">
        <button
          ref="cancelButton"
          type="button"
          :disabled="busy"
          @click="emit('cancel')"
        >
          {{ cancelLabel }}
        </button>
        <button
          ref="confirmButton"
          type="button"
          :disabled="busy"
          @click="emit('confirm')"
        >
          {{ confirmLabel }}
        </button>
      </div>
    </div>
  </div>
</template>
