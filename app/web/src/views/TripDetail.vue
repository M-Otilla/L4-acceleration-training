<script setup>
import { onMounted, ref } from 'vue';
import { listTrips } from '../api/tripsClient.js';

// Placeholder detail page: shows the trip name. F3 adds people content.
const props = defineProps({
  tripId: { type: String, required: true },
});

const LOAD_FAILED_MESSAGE = 'Something went wrong. Please try again.';
const NOT_FOUND_MESSAGE = 'Trip not found.';

const status = ref('loading');
const tripName = ref('');
const errorMessage = ref('');

async function loadTrip() {
  status.value = 'loading';
  try {
    const response = await listTrips();
    if (!response.ok) {
      errorMessage.value = LOAD_FAILED_MESSAGE;
      status.value = 'error';
      return;
    }
    const trip = response.body.trips.find((item) => String(item.id) === props.tripId);
    if (trip) {
      tripName.value = trip.name;
      status.value = 'ready';
    } else {
      errorMessage.value = NOT_FOUND_MESSAGE;
      status.value = 'error';
    }
  } catch {
    errorMessage.value = LOAD_FAILED_MESSAGE;
    status.value = 'error';
  }
}

onMounted(loadTrip);
</script>

<template>
  <main class="trip-detail">
    <p v-if="status === 'loading'" role="status">Loading trip…</p>
    <div v-else-if="status === 'error'" role="alert">{{ errorMessage }}</div>
    <h1 v-else>{{ tripName }}</h1>

    <p><router-link :to="{ name: 'trips' }">Back to trips</router-link></p>
  </main>
</template>
