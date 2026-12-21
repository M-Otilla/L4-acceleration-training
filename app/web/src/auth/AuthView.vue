<script setup>
import { computed, nextTick, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { login, register } from './authClient.js';

const props = defineProps({
  mode: {
    type: String,
    required: true,
    validator: (value) => value === 'register' || value === 'login',
  },
});

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 254;
const MAX_SURNAME_LENGTH = 100;
const MIN_PASSWORD_LENGTH = 12;
const EMAIL_MESSAGE = 'Please enter an email address.';
const SURNAME_REQUIRED_MESSAGE = 'Enter your surname';
const SURNAME_TOO_LONG_MESSAGE = 'Surnames must be 100 characters or fewer';
const PASSWORD_MESSAGE = 'Password is weak, minimum length is 12';
const LOGIN_FAILURE_MESSAGE = 'Invalid email or password.';
const GENERIC_ERROR_MESSAGE = 'Something went wrong. Please try again.';
const TRIP_LIST_ROUTE_NAME = 'trips';
const FIELD_ORDER = ['email', 'surname', 'password'];

const router = useRouter();
const isRegister = computed(() => props.mode === 'register');

const form = reactive({ email: '', surname: '', password: '' });
const fieldErrors = reactive({ email: '', surname: '', password: '' });
const formError = ref('');
const pending = ref(false);

const emailInput = ref(null);
const surnameInput = ref(null);
const passwordInput = ref(null);
const inputRefs = { email: emailInput, surname: surnameInput, password: passwordInput };

const submitLabel = computed(() => {
  if (isRegister.value) {
    return pending.value ? 'Creating account…' : 'Create account';
  }
  return pending.value ? 'Logging in…' : 'Log in';
});

function hasFieldErrors(errors) {
  return FIELD_ORDER.some((key) => Boolean(errors[key]));
}

// Client-side checks mirror the server rules so the user sees field errors before submitting.
// Login only checks for a blank email; other credential problems are reported by the server.
function validate() {
  const errors = { email: '', surname: '', password: '' };
  const email = form.email.trim();

  if (isRegister.value) {
    if (!email || email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email)) {
      errors.email = EMAIL_MESSAGE;
    }
    const surname = form.surname.trim();
    if (!surname) {
      errors.surname = SURNAME_REQUIRED_MESSAGE;
    } else if (surname.length > MAX_SURNAME_LENGTH) {
      errors.surname = SURNAME_TOO_LONG_MESSAGE;
    }
    if (form.password.length < MIN_PASSWORD_LENGTH) {
      errors.password = PASSWORD_MESSAGE;
    }
  } else if (!email) {
    errors.email = EMAIL_MESSAGE;
  }

  return errors;
}

function applyServerFieldErrors(fields) {
  for (const key of FIELD_ORDER) {
    if (typeof fields[key] === 'string') {
      fieldErrors[key] = fields[key];
    }
  }
}

async function submitRegistration() {
  const response = await register({
    email: form.email.trim(),
    surname: form.surname.trim(),
    password: form.password,
  });

  if (response.ok) {
    return true;
  }

  const fields = response.body?.error?.fields;
  if (fields && typeof fields === 'object') {
    applyServerFieldErrors(fields);
  } else {
    formError.value = GENERIC_ERROR_MESSAGE;
  }
  return false;
}

async function submitLogin() {
  const response = await login({
    email: form.email.trim(),
    password: form.password,
  });

  if (response.ok) {
    return true;
  }

  formError.value = response.status === 401 ? LOGIN_FAILURE_MESSAGE : GENERIC_ERROR_MESSAGE;
  return false;
}

async function focusFirstInvalid() {
  await nextTick();
  const firstInvalidKey = FIELD_ORDER.find((key) => fieldErrors[key] && inputRefs[key].value);
  const target = firstInvalidKey ? inputRefs[firstInvalidKey].value : emailInput.value;
  target?.focus();
}

async function onSubmit() {
  if (pending.value) {
    return;
  }

  formError.value = '';
  const errors = validate();
  Object.assign(fieldErrors, errors);
  if (hasFieldErrors(errors)) {
    await focusFirstInvalid();
    return;
  }

  pending.value = true;
  let succeeded = false;
  try {
    succeeded = isRegister.value ? await submitRegistration() : await submitLogin();
  } catch {
    // Network or unexpected response failure: show a generic message; the form stays usable.
    formError.value = GENERIC_ERROR_MESSAGE;
  } finally {
    pending.value = false;
  }

  if (succeeded) {
    await router.push({ name: TRIP_LIST_ROUTE_NAME });
    return;
  }
  await focusFirstInvalid();
}

function isInvalid(key) {
  if (fieldErrors[key]) {
    return true;
  }
  return !isRegister.value && Boolean(formError.value) && key !== 'surname';
}

function describedBy(key) {
  const ids = [];
  if (fieldErrors[key]) {
    ids.push(`${key}-error`);
  }
  if (!isRegister.value && formError.value && key !== 'surname') {
    ids.push('form-error');
  }
  return ids.length ? ids.join(' ') : undefined;
}
</script>

<template>
  <main class="auth-view">
    <h1>{{ isRegister ? 'Create account' : 'Log in' }}</h1>

    <p v-if="isRegister" class="form-hint">All fields are required.</p>

    <div v-if="formError" id="form-error" role="alert" class="form-error">
      {{ formError }}
    </div>

    <form novalidate :aria-busy="pending ? 'true' : undefined" @submit.prevent="onSubmit">
      <div class="field">
        <label for="email">Email address</label>
        <input
          id="email"
          ref="emailInput"
          v-model="form.email"
          type="email"
          name="email"
          autocomplete="email"
          required
          aria-required="true"
          :aria-invalid="isInvalid('email') ? 'true' : undefined"
          :aria-describedby="describedBy('email')"
        />
        <p v-if="fieldErrors.email" id="email-error" class="field-error">{{ fieldErrors.email }}</p>
      </div>

      <div v-if="isRegister" class="field">
        <label for="surname">Surname</label>
        <input
          id="surname"
          ref="surnameInput"
          v-model="form.surname"
          type="text"
          name="surname"
          autocomplete="family-name"
          required
          aria-required="true"
          :aria-invalid="isInvalid('surname') ? 'true' : undefined"
          :aria-describedby="describedBy('surname')"
        />
        <p v-if="fieldErrors.surname" id="surname-error" class="field-error">{{ fieldErrors.surname }}</p>
      </div>

      <div class="field">
        <label for="password">Password</label>
        <input
          id="password"
          ref="passwordInput"
          v-model="form.password"
          type="password"
          name="password"
          :autocomplete="isRegister ? 'new-password' : 'current-password'"
          required
          aria-required="true"
          :aria-invalid="isInvalid('password') ? 'true' : undefined"
          :aria-describedby="describedBy('password')"
        />
        <p v-if="fieldErrors.password" id="password-error" class="field-error">{{ fieldErrors.password }}</p>
      </div>

      <p v-if="pending" role="status" class="form-hint">Please wait while we process your request.</p>

      <button type="submit" :disabled="pending" :aria-disabled="pending ? 'true' : undefined">
        {{ submitLabel }}
      </button>
    </form>

    <p v-if="isRegister">
      Already have an account? <router-link :to="{ name: 'login' }">Log in</router-link>
    </p>
    <p v-else>
      New here? <router-link :to="{ name: 'register' }">Create an account</router-link>
    </p>
  </main>
</template>
