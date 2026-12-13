<template>
  <div
    class="relative w-full flex-1 flex flex-col rounded-t-3xl p-2 m-1 mb-0 items-center align-top min-h-18 bg-linear-to-b from-emerald-100/80 via-emerald-50/60 to-transparent dark:from-emerald-500/15 dark:via-emerald-500/5 dark:to-transparent"
  >
    <!-- Soft halo + hairline so the panel feels like it's glowing up from the edge -->
    <div
      aria-hidden="true"
      class="pointer-events-none absolute left-1/2 top-0 size-20 -translate-x-1/2 rounded-full bg-emerald-400/25 blur-2xl dark:bg-emerald-500/20"
    />
    <div
      aria-hidden="true"
      class="pointer-events-none absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent via-emerald-300/70 to-transparent dark:via-emerald-400/30"
    />

    <Button
      variant="outline"
      size="icon"
      class="group relative rounded-full border-emerald-200/80 bg-white/80 text-emerald-600 shadow-sm backdrop-blur transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-300 hover:bg-white hover:text-emerald-700 hover:shadow-md focus-visible:ring-emerald-400/40 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-200 dark:hover:bg-emerald-500/20"
      :aria-label="showInactiveThreads ? 'Hide inactive threads' : 'Show inactive threads'"
      :aria-expanded="showInactiveThreads"
      @click="showInactiveThreads = !showInactiveThreads"
    >
      <ChevronDown
        class="size-4 transition-transform duration-300 ease-out"
        :class="
          showInactiveThreads
            ? 'rotate-180 group-hover:-translate-y-0.5'
            : 'group-hover:translate-y-0.5'
        "
      />
    </Button>
  </div>
</template>

<script setup lang="ts">
import { ChevronDown } from '@lucide/vue'
import { Button } from '@/components/ui/button'

const showInactiveThreads = defineModel<boolean>('showInactiveThreads', { required: true })
</script>
