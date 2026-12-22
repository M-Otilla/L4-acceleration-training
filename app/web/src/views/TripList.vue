<script setup>
import { computed, nextTick, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { createTrip, deleteTrip, listTrips } from '../api/tripsClient.js';
import ConfirmDialog from '../components/ConfirmDialog.vue';

const MAX_NAME_LENGTH = 100;
const NAME_REQUIRED_MESSAGE = 'Enter a trip name';
const NAME_TOO_LONG_MESSAGE = 'Trip names must be 100 characters or fewer';
const NAME_TAKEN_MESSAGE = 'User already exists';
const CREATE_FAILED_MESSAGE = "We couldn't create your trip. Please try again.";
const DELETE_FAILED_MESSAGE = "We couldn't delete this trip. Please try again.";
const LOAD_FAILED_MESSAGE = 'Something went wrong. Please try again.';
const TRIP_DETAIL_ROUTE_NAME = 'trip-detail';

const router = useRouter();

const trips = ref([]);
const loading = ref(true);
const loadError = ref('');
const announcement = ref('');
const headingRef = ref(null);

const name = ref('');
const nameError = ref('');
const formError = ref('');
const creating = ref(false);
const nameInput = ref(null);

const pendingDelete = ref(null);
const deleting = ref(false);
const deleteError = ref('');

const deleteMessage = computed(() =>
  pendingDelete.value
    ? `Delete ‘${pendingDelete.value.name}’ and all its people, expenses, and payments? This cannot be undone.`
    : '',
);

// Counts characters by code point so that the limit matches the API.
function validateName(rawName) {
  const trimmed = rawName.trim();
  if (!trimmed) {
    return NAME_REQUIRED_MESSAGE;
  }
  if ([...trimmed].length > MAX_NAME_LENGTH) {
    return NAME_TOO_LONG_MESSAGE;
  }
  return '';
}

async function focusName() {
  await nextTick();
  nameInput.value?.focus();
}

async function loadTrips() {
  loading.value = true;
  loadError.value = '';
  try {
    const response = await listTrips();
    if (response.ok) {
      trips.value = response.body.trips;
    } else {
      loadError.value = LOAD_FAILED_MESSAGE;
    }
  } catch {
    loadError.value = LOAD_FAILED_MESSAGE;
  } finally {
    loading.value = false;
  }
}

onMounted(loadTrips);

async function onCreate() {
  if (creating.value) {
    return;
  }

  formError.value = '';
  nameError.value = validateName(name.value);
  if (nameError.value) {
    await focusName();
    return;
  }

  creating.value = true;
  let createdId = null;
  try {
    const response = await createTrip({ name: name.value.trim() });
    if (response.ok) {
      createdId = response.body.id;
    } else if (response.status === 409) {
      nameError.value = NAME_TAKEN_MESSAGE;
    } else if (response.status === 400 && response.body?.error?.fields?.name) {
      nameError.value = response.body.error.fields.name;
    } else {
      formError.value = CREATE_FAILED_MESSAGE;
    }
  } catch {
    formError.value = CREATE_FAILED_MESSAGE;
  } finally {
    creating.value = false;
  }

  if (createdId === null) {
    // The entered name is kept so the user can correct or retry.
    await focusName();
    return;
  }

  announcement.value = 'Trip created.';
  await router.push({ name: TRIP_DETAIL_ROUTE_NAME, params: { tripId: String(createdId) } });
}

function requestDelete(trip) {
  deleteError.value = '';
  pendingDelete.value = trip;
}

function cancelDelete() {
  pendingDelete.value = null;
}

async function onConfirmDelete() {
  const trip = pendingDelete.value;
  if (!trip || deleting.value) {
    return;
  }

  deleting.value = true;
  deleteError.value = '';
  let deleted = false;
  try {
    const response = await deleteTrip(trip.id);
    if (response.ok) {
      deleted = true;
    } else {
      deleteError.value = DELETE_FAILED_MESSAGE;
    }
  } catch {
    deleteError.value = DELETE_FAILED_MESSAGE;
  } finally {
    deleting.value = false;
    pendingDelete.value = null;
  }

  if (deleted) {
    trips.value = trips.value.filter((item) => item.id !== trip.id);
    announcement.value = 'Trip deleted.';
    // The trigger is removed with the trip, so move focus to the page heading.
    await nextTick();
    headingRef.value?.focus();
  }
}
</script>

<template>
  <main class="trip-list">
    <h1 ref="headingRef" tabindex="-1">Trips</h1>

    <p class="sr-only" role="status" aria-live="polite">{{ announcement }}</p>

    <p v-if="loading" role="status">Loading trips…</p>
    <div v-else-if="loadError" role="alert">{{ loadError }}</div>

    <template v-else>
      <div v-if="deleteError" role="alert">{{ deleteError }}</div>

      <div v-if="trips.length === 0" class="empty-state">
        <p role="status">No trips yet. Create your first trip to get started.</p>
        <button type="button" @click="focusName">Create trip</button>
      </div>

      <ul v-else aria-label="Your trips">
        <li v-for="trip in trips" :key="trip.id">
          <router-link :to="{ name: 'trip-detail', params: { tripId: String(trip.id) } }">
            {{ trip.name }}
          </router-link>
          <button
            type="button"
            :aria-label="`Delete trip ${trip.name}`"
            :disabled="deleting"
            @click="requestDelete(trip)"
          >
            Delete
          </button>
        </li>
      </ul>
    </template>

    <section aria-labelledby="create-trip-heading">
      <h2 id="create-trip-heading">New trip</h2>
      <form novalidate :aria-busy="creating ? 'true' : undefined" @submit.prevent="onCreate">
        <div class="field">
          <label for="trip-name">Trip name</label>
          <input
            id="trip-name"
            ref="nameInput"
            v-model="name"
            type="text"
            name="name"
            required
            aria-required="true"
            :aria-invalid="nameError ? 'true' : undefined"
            :aria-describedby="nameError ? 'trip-name-error' : undefined"
          />
          <p v-if="nameError" id="trip-name-error" class="field-error">{{ nameError }}</p>
        </div>
        <div v-if="formError" role="alert" class="form-error">{{ formError }}</div>
        <button type="submit" :disabled="creating" :aria-disabled="creating ? 'true' : undefined">
          {{ creating ? 'Creating…' : 'Create' }}
        </button>
      </form>
    </section>

    <ConfirmDialog
      :open="pendingDelete !== null"
      title="Delete trip?"
      :message="deleteMessage"
      confirm-label="Delete trip"
      cancel-label="Cancel"
      :busy="deleting"
      @confirm="onConfirmDelete"
      @cancel="cancelDelete"
    />
  </main>
</template>
