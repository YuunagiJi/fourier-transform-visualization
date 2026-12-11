<script setup lang="ts">
import katex from 'katex'
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    tex: string
    display?: boolean
  }>(),
  { display: true },
)

const html = computed(() =>
  katex.renderToString(props.tex, {
    displayMode: props.display,
    throwOnError: false,
    strict: false,
  }),
)
</script>

<template>
  <div class="formula-block" v-html="html" />
</template>

<style scoped>
.formula-block {
  overflow-x: auto;
  overflow-y: hidden;
  color: var(--text-strong);
}

.formula-block :deep(.katex) {
  font-size: 1.02em;
}

.formula-block :deep(.katex-display) {
  margin: 0.4rem 0;
}
</style>
