<template>
  <div class="live-announcer">
    <p class="visually-hidden" role="status" aria-live="polite" aria-atomic="true">{{ statusMessage }}</p>
    <p class="visually-hidden" role="alert" aria-live="assertive" aria-atomic="true">{{ alertMessage }}</p>
  </div>
</template>

<script setup lang="ts">
import { useLiveAnnouncer } from '@/live-announcer';

const { statusMessage, alertMessage } = useLiveAnnouncer();
</script>

<style scoped>
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
