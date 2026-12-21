import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory } from 'vue-router';
import AuthView from '../../src/auth/AuthView.vue';
import { createAppRouter } from '../../src/router.js';
import { login, register } from '../../src/auth/authClient.js';

vi.mock('../../src/auth/authClient.js', () => ({
  register: vi.fn(),
  login: vi.fn(),
}));

const VALID_PASSWORD = 'correct horse battery';
const LOGIN_FAILURE = 'Invalid email or password.';

const mounted = [];

async function mountView(mode, path) {
  const router = createAppRouter(createMemoryHistory());
  await router.push(path);
  await router.isReady();
  const wrapper = mount(AuthView, {
    props: { mode },
    attachTo: document.body,
    global: { plugins: [router] },
  });
  mounted.push(wrapper);
  return { wrapper, router };
}

function setField(wrapper, selector, value) {
  return wrapper.find(selector).setValue(value);
}

async function submit(wrapper) {
  await wrapper.find('form').trigger('submit');
  await flushPromises();
}

function registrationFields(overrides = {}) {
  return {
    email: 'ada@example.com',
    surname: 'Lovelace',
    password: VALID_PASSWORD,
    ...overrides,
  };
}

async function fillRegistration(wrapper, values) {
  await setField(wrapper, '#email', values.email);
  await setField(wrapper, '#surname', values.surname);
  await setField(wrapper, '#password', values.password);
}

const SUCCESS_RESPONSE = {
  ok: true,
  status: 201,
  body: { user: { id: 1, surname: 'Lovelace' } },
};

describe('AuthView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    while (mounted.length) {
      mounted.pop().unmount();
    }
    document.body.innerHTML = '';
  });

  it('F1.AC1 successful registration navigates to the trip list', async () => {
    register.mockResolvedValue(SUCCESS_RESPONSE);
    const { wrapper, router } = await mountView('register', '/register');

    await fillRegistration(wrapper, registrationFields({ surname: '  Lovelace  ' }));
    await submit(wrapper);

    expect(register).toHaveBeenCalledWith({
      email: 'ada@example.com',
      surname: 'Lovelace',
      password: VALID_PASSWORD,
    });
    expect(router.currentRoute.value.path).toBe('/trips');
  });

  it('F1.AC2 registration shows specified field and duplicate-email feedback', async () => {
    const { wrapper, router } = await mountView('register', '/register');

    // Malformed email: no request, field-specific message, focus moves to the email field.
    await fillRegistration(wrapper, registrationFields({ email: 'not-an-email' }));
    await submit(wrapper);
    expect(wrapper.find('#email-error').text()).toBe('Please enter an email address.');
    expect(wrapper.find('#email').attributes('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(wrapper.find('#email').element);
    expect(register).not.toHaveBeenCalled();

    // Short password: no request, message next to the password field.
    await setField(wrapper, '#email', 'ada@example.com');
    await setField(wrapper, '#password', 'short');
    await submit(wrapper);
    expect(wrapper.find('#password-error').text()).toBe('Password is weak, minimum length is 12');
    expect(document.activeElement).toBe(wrapper.find('#password').element);
    expect(register).not.toHaveBeenCalled();

    // Duplicate email reported by the server: generic field message, no navigation.
    register.mockResolvedValue({
      ok: false,
      status: 400,
      body: { error: { code: 'validation_failed', fields: { email: 'This email is invalid' } } },
    });
    await setField(wrapper, '#password', VALID_PASSWORD);
    await submit(wrapper);
    expect(wrapper.find('#email-error').text()).toBe('This email is invalid');
    expect(document.activeElement).toBe(wrapper.find('#email').element);
    expect(router.currentRoute.value.path).toBe('/register');
  });

  it('F1.AC3 login submits credentials and navigates on success', async () => {
    login.mockResolvedValue({ ok: true, status: 200, body: { user: { id: 1, surname: 'Lovelace' } } });
    const { wrapper, router } = await mountView('login', '/login');

    await setField(wrapper, '#email', '  Ada@Example.com  ');
    await setField(wrapper, '#password', VALID_PASSWORD);
    await submit(wrapper);

    expect(login).toHaveBeenCalledWith({ email: 'Ada@Example.com', password: VALID_PASSWORD });
    expect(router.currentRoute.value.path).toBe('/trips');
  });

  it('F1.AC4 unknown-email and wrong-password failures show the same message', async () => {
    login.mockResolvedValue({
      ok: false,
      status: 401,
      body: { error: { code: 'invalid_credentials', message: LOGIN_FAILURE } },
    });

    const unknown = await mountView('login', '/login');
    await setField(unknown.wrapper, '#email', 'nobody@example.com');
    await setField(unknown.wrapper, '#password', VALID_PASSWORD);
    await submit(unknown.wrapper);
    const unknownMessage = unknown.wrapper.find('#form-error').text();

    const wrongPassword = await mountView('login', '/login');
    await setField(wrongPassword.wrapper, '#email', 'ada@example.com');
    await setField(wrongPassword.wrapper, '#password', 'wrong password value');
    await submit(wrongPassword.wrapper);
    const wrongPasswordMessage = wrongPassword.wrapper.find('#form-error').text();

    expect(unknownMessage).toBe(LOGIN_FAILURE);
    expect(wrongPasswordMessage).toBe(unknownMessage);
    expect(unknown.router.currentRoute.value.path).toBe('/login');
    expect(wrongPassword.router.currentRoute.value.path).toBe('/login');
  });

  it('F1.AC10 registration form requires a surname and shows its validation messages', async () => {
    const { wrapper, router } = await mountView('register', '/register');

    // Blank after trimming: message next to the surname field, focus moves there.
    await fillRegistration(wrapper, registrationFields({ surname: '   ' }));
    await submit(wrapper);
    expect(wrapper.find('#surname-error').text()).toBe('Enter your surname');
    expect(wrapper.find('#surname').attributes('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(wrapper.find('#surname').element);
    expect(register).not.toHaveBeenCalled();

    // Longer than 100 characters after trimming.
    await setField(wrapper, '#surname', 'a'.repeat(101));
    await submit(wrapper);
    expect(wrapper.find('#surname-error').text()).toBe('Surnames must be 100 characters or fewer');
    expect(register).not.toHaveBeenCalled();

    // Exactly 100 characters is accepted and sent trimmed.
    register.mockResolvedValue(SUCCESS_RESPONSE);
    await setField(wrapper, '#surname', `  ${'a'.repeat(100)}  `);
    await submit(wrapper);
    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({ surname: 'a'.repeat(100) }),
    );
    expect(router.currentRoute.value.path).toBe('/trips');
  });

  it('F1.AC1 registration in progress ignores duplicate submissions', async () => {
    register.mockReturnValue(new Promise(() => {}));
    const { wrapper } = await mountView('register', '/register');

    await fillRegistration(wrapper, registrationFields());
    await wrapper.find('form').trigger('submit');
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(register).toHaveBeenCalledTimes(1);
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeDefined();
  });
});
