import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory } from 'vue-router';
import TripList from '../../src/views/TripList.vue';
import { createAppRouter } from '../../src/router.js';
import { createTrip, deleteTrip, listTrips } from '../../src/api/tripsClient.js';

vi.mock('../../src/api/tripsClient.js', () => ({
  listTrips: vi.fn(),
  createTrip: vi.fn(),
  deleteTrip: vi.fn(),
}));

const EMPTY_MESSAGE = 'No trips yet. Create your first trip to get started.';
const NAME_REQUIRED = 'Enter a trip name';
const NAME_TOO_LONG = 'Trip names must be 100 characters or fewer';
const NAME_TAKEN = 'User already exists';
const CREATE_FAILED = "We couldn't create your trip. Please try again.";
const DELETE_FAILED = "We couldn't delete this trip. Please try again.";

const LISBON = { id: 1, name: 'Lisbon 2027', createdAt: '2026-12-22T09:00:00.000Z' };
const PORTO = { id: 2, name: 'Porto', createdAt: '2026-12-23T09:00:00.000Z' };

const mounted = [];

function listResponse(trips) {
  return { ok: true, status: 200, body: { trips } };
}

async function mountList(trips = []) {
  listTrips.mockResolvedValue(listResponse(trips));
  const router = createAppRouter(createMemoryHistory());
  await router.push('/trips');
  await router.isReady();
  const wrapper = mount(TripList, {
    attachTo: document.body,
    global: { plugins: [router] },
  });
  mounted.push(wrapper);
  await flushPromises();
  return { wrapper, router };
}

function buttonWithText(wrapper, text) {
  return wrapper.findAll('button').find((button) => button.text() === text);
}

async function submitName(wrapper, value) {
  await wrapper.find('#trip-name').setValue(value);
  await wrapper.find('form').trigger('submit');
  await flushPromises();
}

describe('TripList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    while (mounted.length) {
      mounted.pop().unmount();
    }
    document.body.innerHTML = '';
  });

  it('F2.AC1 successful creation opens the new trip\'s detail page', async () => {
    createTrip.mockResolvedValue({ ok: true, status: 201, body: { id: 12 } });
    const { wrapper, router } = await mountList([]);

    await submitName(wrapper, '  Lisbon 2027  ');

    expect(createTrip).toHaveBeenCalledWith({ name: 'Lisbon 2027' });
    expect(router.currentRoute.value.path).toBe('/trips/12');
  });

  it('F2.AC1 a failed creation keeps the entered name and shows the create error', async () => {
    createTrip.mockResolvedValue({ ok: false, status: 500, body: { error: { code: 'server_error' } } });
    const { wrapper, router } = await mountList([]);

    await submitName(wrapper, 'Lisbon 2027');

    expect(wrapper.find('[role="alert"]').text()).toBe(CREATE_FAILED);
    expect(wrapper.find('#trip-name').element.value).toBe('Lisbon 2027');
    expect(router.currentRoute.value.path).toBe('/trips');
  });

  it('F2.AC2 blank and over-100-character names show the specified messages and submit nothing', async () => {
    const { wrapper } = await mountList([]);

    await submitName(wrapper, '   ');
    expect(wrapper.find('#trip-name-error').text()).toBe(NAME_REQUIRED);
    expect(wrapper.find('#trip-name').attributes('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(wrapper.find('#trip-name').element);

    await submitName(wrapper, 'a'.repeat(101));
    expect(wrapper.find('#trip-name-error').text()).toBe(NAME_TOO_LONG);

    expect(createTrip).not.toHaveBeenCalled();
  });

  it('F2.AC4 renders only the returned trips in order and the empty state with a Create trip action', async () => {
    const first = await mountList([LISBON, PORTO]);
    const names = first.wrapper.findAll('li a').map((link) => link.text());
    expect(names).toEqual(['Lisbon 2027', 'Porto']);
    expect(first.wrapper.text()).not.toContain(EMPTY_MESSAGE);
    first.wrapper.unmount();
    mounted.pop();

    const empty = await mountList([]);
    expect(empty.wrapper.text()).toContain(EMPTY_MESSAGE);
    expect(empty.wrapper.findAll('li')).toHaveLength(0);
    expect(buttonWithText(empty.wrapper, 'Create trip').exists()).toBe(true);
  });

  it('F2.AC4 shows a loading status until the trip list has loaded', async () => {
    listTrips.mockReturnValue(new Promise(() => {}));
    const router = createAppRouter(createMemoryHistory());
    await router.push('/trips');
    await router.isReady();
    const wrapper = mount(TripList, { global: { plugins: [router] } });
    mounted.push(wrapper);

    const loadingStatus = wrapper.findAll('[role="status"]').find((node) => node.text() === 'Loading trips…');
    expect(loadingStatus).toBeDefined();
    expect(wrapper.findAll('li')).toHaveLength(0);
  });

  it('F2.AC5 cancel from the confirmation leaves the trip in the list and calls no delete', async () => {
    const { wrapper } = await mountList([LISBON, PORTO]);

    await wrapper.find('button[aria-label="Delete trip Lisbon 2027"]').trigger('click');
    expect(wrapper.find('[role="alertdialog"]').text()).toContain(
      'Delete ‘Lisbon 2027’ and all its people, expenses, and payments? This cannot be undone.',
    );
    await buttonWithText(wrapper, 'Cancel').trigger('click');
    await flushPromises();

    expect(deleteTrip).not.toHaveBeenCalled();
    expect(wrapper.findAll('li a').map((link) => link.text())).toEqual(['Lisbon 2027', 'Porto']);
  });

  it('F2.AC6 confirmed deletion removes the trip from the list', async () => {
    deleteTrip.mockResolvedValue({ ok: true, status: 204, body: null });
    const { wrapper } = await mountList([LISBON, PORTO]);

    await wrapper.find('button[aria-label="Delete trip Lisbon 2027"]').trigger('click');
    await buttonWithText(wrapper, 'Delete trip').trigger('click');
    await flushPromises();

    expect(deleteTrip).toHaveBeenCalledWith(1);
    expect(wrapper.findAll('li a').map((link) => link.text())).toEqual(['Porto']);
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false);
  });

  it('F2.AC6 a failed deletion keeps the trip visible and shows the delete error', async () => {
    deleteTrip.mockResolvedValue({ ok: false, status: 500, body: { error: { code: 'server_error' } } });
    const { wrapper } = await mountList([LISBON]);

    await wrapper.find('button[aria-label="Delete trip Lisbon 2027"]').trigger('click');
    await buttonWithText(wrapper, 'Delete trip').trigger('click');
    await flushPromises();

    expect(wrapper.findAll('li a').map((link) => link.text())).toEqual(['Lisbon 2027']);
    expect(wrapper.find('[role="alert"]').text()).toBe(DELETE_FAILED);
  });

  it('F2.AC8 a duplicate name shows User already exists and creates nothing', async () => {
    createTrip.mockResolvedValue({
      ok: false,
      status: 409,
      body: { error: { code: 'trip_name_taken', message: 'User already exists' } },
    });
    const { wrapper, router } = await mountList([LISBON]);

    await submitName(wrapper, 'lisbon 2027');

    expect(createTrip).toHaveBeenCalledTimes(1);
    expect(wrapper.find('#trip-name-error').text()).toBe(NAME_TAKEN);
    expect(wrapper.find('#trip-name').element.value).toBe('lisbon 2027');
    expect(router.currentRoute.value.path).toBe('/trips');
  });
});
