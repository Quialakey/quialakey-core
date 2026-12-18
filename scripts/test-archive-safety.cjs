const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const archiveCode = source.slice(source.indexOf('const pendingArchiveSlots ='), source.indexOf('async function reserveSelectedSet('))
  + source.slice(source.indexOf('async function archiveSelectedKey('), source.indexOf('function openContactsPanel('));

async function check(registry, action, failure, onlyOneReservation = false, scope = 'key') {
  const events = [];
  const storage = new Map();
  const original = { id: 'T2-4', category: 'T2', number: 4, owner: 'ASTIER', property: 'Adresse test', sets: [{
    id: 'main', status: 'out', holderReservationId: 'reservation-test',
    reservations: [{ id: 'reservation-test', person: 'Marc FRAYSSE', company: 'Orpi', phone: '0613114483', createdAt: '21/09/2026 16:00' }],
    history: [{ id: 'previous', type: 'reserved' }],
  }, {
    id: 'double', status: 'available', reservations: [{ id: 'other-reservation', createdAt: '21/09/2026 16:00' }],
    history: [{ id: 'other-history', type: 'reserved' }],
  }] };
  if (onlyOneReservation) original.sets.pop();
  let remote = [{ id: 'other-device-archive', key: { owner: 'AUTRE' } }];
  let reads = 0;
  let writes = 0;
  const context = {
    console: { warn() {} }, Date, Intl, JSON, Map, Set, Object,
    activeRegistry: registry, selectedArchiveRecord: null, selectedId: 'T2-4', selectedSetId: 'main',
    activeKeyControlAction: null, isConfirmingReturn: false,
    tableSettings: { saleCelebrationEnabled: true }, showSaleCelebration: () => events.push(['celebration']),
    beginKeyControlAction: (button) => {
      events.push(['begin', button.id]);
      context.activeKeyControlAction = { pending: false };
      return true;
    },
    clearKeyControlAction: () => { events.push(['end']); context.activeKeyControlAction = null; },
    rentedBtn: { id: 'rentedBtn' }, removedBtn: { id: 'removedBtn' },
    keys: [structuredClone(original)], archives: [], pendingCloudSync: Promise.resolve(), cloudRowVersions: new Map(),
    registryConfig: { location: { keysStorageKey: 'location', archivesStorageKey: 'location-archives', archiveActionLabel: 'Loue' }, transaction: { keysStorageKey: 'transaction', archivesStorageKey: 'transaction-archives', archiveActionLabel: 'Compromis' } },
    movementPhoneInput: { value: onlyOneReservation ? '' : '0102030405' }, movementCompanyInput: { value: '' }, movementNoteInput: { value: '' },
    contactSelect: { value: '' }, isActiveReservation: (reservation) => Boolean(reservation.createdAt),
    getSelectedKey: () => context.keys[0], getSelectedSet: (key) => key.sets[0], getSetForReservation: (key) => key?.sets[0],
    promptArchiveScope: async () => scope,
    normalizeMovementSignatureResult: (value) => ({ signature: value }),
    renumberKeySets: (sets) => sets.map((set, index) => ({ ...set, id: index ? 'double' : 'main', label: `Jeu ${index + 1}` })),
    markDirtyKeySlot: () => events.push(['dirty-slot']),
    isPendingAddedKeySetDraft: () => false,
    getRegistryConfig: () => context.registryConfig[context.activeRegistry],
    ensureMovementActor: () => { events.push(['ensure-actor']); return !onlyOneReservation; },
    ensureCompletePhoneNumber: () => { events.push(['ensure-phone']); return !onlyOneReservation; },
    getTypedMovementActor: () => onlyOneReservation
      ? ({ person: '', company: '', phone: '' })
      : ({ person: 'Intervenant', company: '', phone: '0102030405' }),
    confirm: () => true, promptMovementSignature: async () => 'signature-test', promptCompromiseDate: async () => {
      assert.notEqual(action, 'sold');
      return '2026-09-21';
    },
    rememberUndoStep() {}, createHistoryId: () => 'new-history', getMovementDateText: () => '21/09/2026 17:00',
    getInlineReservationComment: () => '', formatSentenceStart: (s) => s, formatCompanyName: (s) => s, formatPhoneNumber: (s) => s,
    getMovementPersonInputName: () => 'Intervenant', keyLabel: () => 'T2 #4', formatDateOnly: (s) => s,
    syncStorageKeyToCloud: async () => {}, hasPendingStorageKeyChange: () => failure === 'pending',
    parseStorageValue: JSON.parse,
    isStaleCloudWriteError: (error) => error.message === 'stale',
    setRuntimeStorageValue: (key, value) => storage.set(key, value),
    saveCloudRowVersions() {}, scheduleCloudSyncHeartbeat() {},
    loadArchives: () => JSON.parse(storage.get(`${registry}-archives`)),
    alert: (message) => events.push(['alert', message]),
    clearActiveKeySlotForSync: () => { events.push(['clear']); context.keys[0] = { ...original, owner: '', sets: [] }; },
    logActivity: () => events.push(['log']), saveKeys: () => events.push(['saveKeys']),
    finishKeyControlAction: async () => { events.push(['finish']); return true; },
    upsertCloudRow: async (key, records) => {
      writes++;
      assert.equal(key, `${registry}-archives`);
      events.push(['write']);
      if (failure === 'write') return { error: new Error('offline') };
      if (failure === 'conflict' && writes === 1) {
        remote.push({ id: 'concurrent', key: { owner: 'CONCURRENT' } });
        return { error: new Error('stale') };
      }
      remote = JSON.parse(JSON.stringify(records));
      return { error: null };
    },
  };
  context.supabaseClient = failure === 'no-client' ? null : { from: () => ({
    select() { return this; }, eq() { return this; }, async maybeSingle() {
      reads++;
      if (failure === 'read' || (failure === 'confirmation' && writes)) return { error: new Error('offline') };
      if (writes && failure !== 'conflict') {
        if (failure === 'switch') context.activeRegistry = registry === 'location' ? 'transaction' : 'location';
        if (failure === 'edit') context.keys[0].owner = 'MODIFIED';
      }
      events.push([writes ? 'confirm' : 'read']);
      // Model JSONB reordering to exercise content verification.
      const canonical = JSON.parse(context.serializeArchiveForComparison(remote));
      if (failure === 'missing' && writes) canonical.shift();
      if (failure === 'corrupt' && writes) canonical[0].key.owner = 'WRONG';
      return { data: { value: canonical, updated_at: `version-${reads}` }, error: null };
    },
  }) };
  vm.createContext(context);
  vm.runInContext(archiveCode, context);
  if (action === 'reservation') await context.archiveReservationKey('reservation-test');
  else await context.archiveSelectedKey(action);
  const success = !failure || failure === 'conflict';
  assert.equal(events.some(([event]) => event === 'clear'), success && scope === 'key', `${registry}/${action}/${failure}`);
  if (action !== 'reservation') {
    assert.equal(events.filter(([event]) => event === 'begin').length, 1);
    assert.equal(events.filter(([event]) => event === 'end').length, 1);
    assert.equal(context.activeKeyControlAction, null);
  }
  if (success) {
    assert.ok(events.findIndex(([event]) => event === (scope === 'set' ? 'dirty-slot' : 'clear')) >
      events.findIndex(([event]) => event === 'confirm'));
    assert.ok(remote.some((item) => item.key.owner === 'ASTIER'));
    assert.ok(remote.some((item) => item.id === 'other-device-archive'));
    if (failure === 'conflict') assert.ok(remote.some((item) => item.id === 'concurrent'));
    const archived = remote.find((item) => item.key.owner === 'ASTIER');
    if (scope === 'set') {
      assert.equal(archived.scope, 'set');
      assert.equal(archived.key.sets.length, 1);
      assert.equal(context.keys[0].owner, 'ASTIER');
      assert.equal(context.keys[0].sets.length, 1);
      assert.equal(context.keys[0].sets[0].history[0].id, 'other-history');
      assert.ok(events.some(([event]) => event === 'dirty-slot'));
    }
    assert.ok(archived.key.sets.every((set) => set.reservations.length === 0));
    if (!onlyOneReservation && scope === 'key') assert.equal(archived.key.sets[1].history[0].id, 'other-history');
    if (onlyOneReservation) {
      assert.equal(archived.key.sets[0].history[0].person, 'Marc FRAYSSE');
      assert.equal(events.some(([event]) => event === 'ensure-actor' || event === 'ensure-phone'), false);
    }
    if (action === 'reservation') {
      assert.equal(archived.key.sets[0].history[0].person, 'Marc FRAYSSE');
      assert.equal(archived.key.sets[0].history[0].company, 'Orpi');
      assert.equal(archived.key.sets[0].history[0].phone, '0613114483');
      assert.equal(events.some(([event]) => event === 'ensure-actor' || event === 'ensure-phone'), false);
    }
    if (action === 'sold') {
      assert.equal(archived.reason, 'sold');
      assert.equal(archived.compromiseSignedAt, '');
      assert.equal(archived.key.sets[0].history[0].type, 'sold');
      assert.ok(events.some(([event, button]) => event === 'begin' && button === 'rentedBtn'));
      assert.ok(events.findIndex(([event]) => event === 'celebration') > events.findIndex(([event]) => event === 'finish'));
    }
    assert.equal(archived.key.sets[0].history[0].signature, 'signature-test');
    assert.equal(archived.key.sets[0].history[1].id, 'previous');
  } else {
    assert.notEqual(context.keys[0].owner, '');
    const warning = events.find(([event]) => event === 'alert');
    assert.ok(warning);
    assert.doesNotMatch(warning[1], /supabase|stockage|synchronisation|connexion/i);
  }
}

function checkSetRestore() {
  const active = { id: 'T2-4', category: 'T2', number: 4, owner: 'ASTIER', property: 'Adresse test',
    postalCode: '', city: '', sets: [{ id: 'main', label: 'Jeu 1', history: [{ id: 'kept' }] }] };
  const archived = { id: 'archive-set', scope: 'set', key: { ...active,
    sets: [{ id: 'double', label: 'Jeu 2', history: [{ id: 'archived' }] }] } };
  const context = {
    keys: [active], archives: [archived], keySetOptions: [{ id: 'main', label: 'Jeu 1' }, { id: 'double', label: 'Jeu 2' }],
    isKeyFilled: (key) => Boolean(key.owner), normalizeSet: (set) => set, normalizeKey: (key) => key,
    rememberUndoStep() {}, markDirtyKeySlot() {}, resetKeyInfoEditUnlock() {}, logActivity() {},
    saveKeys() {}, saveArchives() {}, render() {}, keyLabel: () => 'T2 #4', alert: (message) => { throw new Error(message); },
  };
  vm.createContext(context);
  vm.runInContext(source.slice(source.indexOf('function findRestoreSlot('), source.indexOf('function matchesFilter(')), context);
  context.restoreArchive('archive-set');
  assert.equal(context.keys[0].sets.map((set) => set.history[0].id).join(','), 'kept,archived');
  assert.equal(context.keys[0].sets.map((set) => set.label).join(','), 'Jeu 1,Jeu 2');
  assert.equal(context.archives.length, 0);
}

function checkConcurrentArchiveSync() {
  const context = {
    Date, Map, Object, JSON,
    registryConfig: { location: { archivesStorageKey: 'location-archives' } },
    parseStorageValue: JSON.parse,
    stringifyCloudValue: (value) => typeof value === 'string' ? value : JSON.stringify(value),
    isKeysStorageKey: () => false,
  };
  vm.createContext(context);
  vm.runInContext(source.slice(source.indexOf('function isArchiveStorageKey('),
    source.indexOf('function finishSuccessfulCloudWrite(')), context);
  const first = { id: 'first', archivedAt: '2026-12-17T15:00:00Z', key: { owner: 'TOSTO' } };
  const second = { id: 'second', archivedAt: '2026-12-17T15:05:00Z', key: { owner: 'SUAU' } };
  const merge = (local, remote, options = {}) => JSON.parse(context.prepareStorageValueForCloud(
    'location-archives', JSON.stringify(local), remote, options));
  assert.deepEqual(merge([first], [first, second], { fullReplace: true }).map((item) => item.id),
    ['first', 'second']);
  assert.deepEqual(merge([second], [first]).map((item) => item.id), ['first', 'second']);

  const tombstone = { id: 'first', _quialakeyArchiveDeletedAt: '2026-12-17T16:00:00Z' };
  assert.equal(merge([tombstone], [first, second]).find((item) => item.id === 'first')
    ._quialakeyArchiveDeletedAt, tombstone._quialakeyArchiveDeletedAt);
  assert.equal(merge([first], [tombstone, second]).find((item) => item.id === 'first')
    ._quialakeyArchiveDeletedAt, tombstone._quialakeyArchiveDeletedAt);
  const revived = { ...first, _quialakeyArchiveRevisionAt: '2026-12-17T16:01:00Z' };
  assert.equal(merge([revived], [tombstone]).find((item) => item.id === 'first')
    .key.owner, 'TOSTO');

  const storage = new Map([['location-archives', JSON.stringify([first, second])]]);
  Object.assign(context, {
    cloudWriteDebounceMs: 300,
    archives: [second],
    normalizeKey: (key) => key,
    getRegistryConfig: () => context.registryConfig.location,
    getRuntimeStorageValue: (key) => storage.get(key) || null,
    setRuntimeStorageValue: (key, value) => { storage.set(key, value); return true; },
    markLocalEdit() {}, clearCloudOnlyStorageWarning() {}, scheduleStorageKeySync() {},
  });
  vm.runInContext(source.slice(source.indexOf('function normalizeArchive('),
    source.indexOf('function migrateArchivedSlots(')), context);
  context.saveArchives(['first']);
  assert.equal(JSON.parse(storage.get('location-archives')).find((item) => item.id === 'first')
    ._quialakeyArchiveDeletedAt?.length > 0, true);
  assert.deepEqual(Array.from(context.loadArchives(), (item) => item.id), ['second']);
}

async function checkCompromiseReservationArchive(scope, otherPerson = 'Marc FRAYSSE') {
  const reservation = { id: 'reserved-main', person: 'Marc FRAYSSE', phone: '0613114483',
    returnsToAgency: false, createdAt: '18/12/2026 10:00' };
  const record = { id: 'compromise-T2-4', reason: 'rented', scope: 'key',
    archivedAt: '2026-12-17T15:00:00Z', compromiseSignedAt: '2026-12-17',
    key: { id: 'T2-4', owner: 'ASTIER', property: 'Adresse test', sets: [
      { id: 'main', label: 'Jeu 1', status: 'available', reservations: [reservation], history: [] },
      { id: 'double', label: 'Jeu 2', status: 'available', reservations: [{ ...reservation,
        id: 'reserved-double', person: otherPerson }], history: [] },
    ] } };
  const events = [];
  const context = {
    Date, JSON, activeRegistry: 'transaction', selectedArchiveRecord: record,
    archives: [record], selectedId: 'archive-compromise-T2-4', selectedSetId: 'main',
    tableSettings: { saleCelebrationEnabled: true },
    getSetForReservation: (key, id) => key?.sets.find((set) => set.reservations.some((item) => item.id === id)),
    isActiveReservation: (item) => Boolean(item.createdAt),
    promptArchiveScope: async () => scope, confirm: () => true,
    promptMovementSignature: async () => ({ signature: 'signed', movementPhotos: { main: 'photo-main', double: 'photo-double' } }),
    normalizeMovementSignatureResult: (value) => value, formatPhoneNumber: (value) => value,
    formatSentenceStart: (value) => value, getInlineReservationComment: () => '',
    getMovementDateText: () => '18/12/2026 10:30', createHistoryId: () => `history-${Math.random()}`,
    keyLabel: () => 'T2 #4', renumberKeySets: (sets) => sets.map((set, index) =>
      ({ ...set, id: index ? 'double' : 'main', label: `Jeu ${index + 1}` })),
    rememberUndoStep: () => events.push('undo'), saveArchives: () => events.push('save'),
    logActivity: (action) => events.push(action), markKeyControlActionForSync: () => events.push('sync-mark'),
    render: () => events.push('render'), syncCloudAfterAction: async () => events.push('sync'),
    showSaleCelebration: () => events.push('celebration'), alert: () => events.push('alert'),
  };
  vm.createContext(context);
  vm.runInContext(source.slice(source.indexOf('async function archiveCompromiseReservation('),
    source.indexOf('async function archiveReservationKey(')), context);
  await context.archiveCompromiseReservation('reserved-main');
  if (scope === 'key' && otherPerson !== reservation.person) {
    assert.deepEqual(events, ['alert']);
    assert.equal(context.archives.length, 1);
    return;
  }
  const authenticated = context.archives.find((item) => item.reason === 'authenticated');
  assert.ok(authenticated);
  assert.equal(authenticated.key.sets.length, scope === 'set' ? 1 : 2);
  assert.ok(authenticated.key.sets.every((set) => set.history[0].type === 'authenticated' &&
    set.history[0].signature === 'signed' && set.history[0].movementPhoto === `photo-${set.id}` &&
    set.reservations.length === 0));
  if (scope === 'key') {
    assert.deepEqual(Array.from(authenticated.key.sets, (set) => set.history[0].reservationId),
      ['reserved-main', 'reserved-double']);
  }
  assert.ok(events.includes('Acte authentique'));
  assert.ok(!events.includes('celebration'));
  assert.ok(events.indexOf('save') < events.indexOf('sync'));
  if (scope === 'set') {
    assert.equal(context.archives.find((item) => item.reason === 'rented')?.key.sets.length, 1);
    assert.equal(context.selectedArchiveRecord.reason, 'rented');
  } else {
    assert.equal(context.archives.length, 1);
    assert.equal(context.selectedArchiveRecord, null);
  }
}

(async () => {
  checkConcurrentArchiveSync();
  checkSetRestore();
  await checkCompromiseReservationArchive('set');
  await checkCompromiseReservationArchive('key');
  await checkCompromiseReservationArchive('key', 'Autre intervenant');
  let count = 0;
  for (const registry of ['location', 'transaction']) {
    for (const action of registry === 'transaction' ? ['reservation', 'removed', 'rented', 'sold'] : ['reservation', 'removed', 'rented']) {
      for (const failure of ['', 'read', 'write', 'confirmation', 'missing', 'corrupt', 'pending', 'no-client', 'switch', 'edit', 'conflict']) {
        await check(registry, action, failure);
        count++;
      }
    }
    await check(registry, 'removed', '', true);
    count++;
    for (const action of ['reservation', 'removed']) {
      await check(registry, action, '', false, 'set');
      count++;
    }
  }
  console.log(`${count} archive safety scenarios passed.`);
})().catch((error) => { console.error(error); process.exitCode = 1; });
